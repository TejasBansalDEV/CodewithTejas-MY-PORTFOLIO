// Package ghsync reads public repositories from GitHub. Each repository needs
// its own request for languages, so those run side by side.
package ghsync

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strings"
	"sync"
)

// Repo is the slice of a GitHub repository the site cares about.
type Repo struct {
	Name        string           `json:"name"`
	FullName    string           `json:"full_name"`
	Description string           `json:"description"`
	URL         string           `json:"url"`
	Homepage    string           `json:"homepage"`
	Topics      []string         `json:"topics"`
	Language    string           `json:"language"`
	Languages   map[string]int64 `json:"languages"`
	Stars       int              `json:"stars"`
	Fork        bool             `json:"fork"`
	Archived    bool             `json:"archived"`
	CreatedAt   string           `json:"created_at"`
	PushedAt    string           `json:"pushed_at"`
}

type raw struct {
	Name        string   `json:"name"`
	FullName    string   `json:"full_name"`
	Description string   `json:"description"`
	HTMLURL     string   `json:"html_url"`
	Homepage    string   `json:"homepage"`
	Topics      []string `json:"topics"`
	Language    string   `json:"language"`
	Stars       int      `json:"stargazers_count"`
	Private     bool     `json:"private"`
	Fork        bool     `json:"fork"`
	Archived    bool     `json:"archived"`
	CreatedAt   string   `json:"created_at"`
	PushedAt    string   `json:"pushed_at"`
}

// Client talks to one GitHub API host. Token is optional.
type Client struct {
	Base  string
	Token string
	HTTP  *http.Client
}

var (
	// ErrNotFound means GitHub has no public thing by that name.
	ErrNotFound = errors.New("GitHub has no public repository or user by that name")
	// ErrLimit means the hourly allowance is spent.
	ErrLimit = errors.New("GitHub's hourly limit is used up. Try again in a while, or add a GITHUB_TOKEN")

	userName = regexp.MustCompile(`^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$`)
	repoName = regexp.MustCompile(`^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/[A-Za-z0-9._-]{1,100}$`)
)

func (c *Client) get(ctx context.Context, path string, into any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.Base+path, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "portfolio-sync")
	if c.Token != "" {
		req.Header.Set("Authorization", "Bearer "+c.Token)
	}
	res, err := c.HTTP.Do(req)
	if err != nil {
		return errors.New("could not reach GitHub")
	}
	defer res.Body.Close()
	switch {
	case res.StatusCode == http.StatusNotFound:
		return ErrNotFound
	case res.StatusCode == http.StatusTooManyRequests,
		res.StatusCode == http.StatusForbidden && res.Header.Get("X-RateLimit-Remaining") == "0":
		return ErrLimit
	case res.StatusCode != http.StatusOK:
		return fmt.Errorf("GitHub answered with status %d", res.StatusCode)
	}
	return json.NewDecoder(res.Body).Decode(into)
}

func (r raw) tidy() Repo {
	home := r.Homepage
	if u, err := url.Parse(home); err != nil || (u.Scheme != "https" && u.Scheme != "http") {
		home = ""
	}
	if r.Topics == nil {
		r.Topics = []string{}
	}
	return Repo{r.Name, r.FullName, r.Description, r.HTMLURL, home, r.Topics, r.Language, map[string]int64{},
		r.Stars, r.Fork, r.Archived, r.CreatedAt, r.PushedAt}
}

// All returns every public repository a user owns, newest push first.
func (c *Client) All(ctx context.Context, user string) ([]Repo, error) {
	if !userName.MatchString(user) {
		return nil, ErrNotFound
	}
	repos := []Repo{}
	for page := 1; page <= 5; page++ {
		var batch []raw
		if err := c.get(ctx, fmt.Sprintf("/users/%s/repos?per_page=100&type=owner&sort=pushed&page=%d", user, page), &batch); err != nil {
			return nil, err
		}
		for _, r := range batch {
			if !r.Private { // a token could see private work; the site never should
				repos = append(repos, r.tidy())
			}
		}
		if len(batch) < 100 {
			break
		}
	}
	c.languages(ctx, repos)
	sort.SliceStable(repos, func(i, j int) bool { return repos[i].PushedAt > repos[j].PushedAt })
	return repos, nil
}

// languages fills in byte counts, eight requests at a time. A repository whose
// request fails keeps its main language, so one hiccup never loses the list.
func (c *Client) languages(ctx context.Context, repos []Repo) {
	var wg sync.WaitGroup
	slots := make(chan struct{}, 8)
	for i := range repos {
		if repos[i].Language == "" {
			continue
		}
		wg.Add(1)
		go func(r *Repo) {
			defer wg.Done()
			slots <- struct{}{}
			defer func() { <-slots }()
			got := map[string]int64{}
			if err := c.get(ctx, "/repos/"+r.FullName+"/languages", &got); err != nil || len(got) == 0 {
				got = map[string]int64{r.Language: 1}
			}
			r.Languages = got
		}(&repos[i])
	}
	wg.Wait()
}

// One returns a single public repository and its README as Markdown.
func (c *Client) One(ctx context.Context, full string) (Repo, string, error) {
	if !repoName.MatchString(full) || strings.Contains(full, "..") {
		return Repo{}, "", ErrNotFound
	}
	var r raw
	if err := c.get(ctx, "/repos/"+full, &r); err != nil {
		return Repo{}, "", err
	}
	if r.Private {
		return Repo{}, "", ErrNotFound
	}
	repo := []Repo{r.tidy()}
	c.languages(ctx, repo)
	var file struct {
		Content string `json:"content"`
	}
	if err := c.get(ctx, "/repos/"+full+"/readme", &file); err != nil {
		return repo[0], "", nil // plenty of repositories have no README
	}
	text, _ := base64.StdEncoding.DecodeString(strings.ReplaceAll(file.Content, "\n", ""))
	return repo[0], string(text), nil
}
