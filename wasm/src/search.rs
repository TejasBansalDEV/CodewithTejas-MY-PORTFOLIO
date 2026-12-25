/// A forgiving match: letters must appear in order, and the score rewards
/// runs, word starts and short titles. Every word in the query has to match.
/// The first line of `text` is the title and counts for more.
pub fn score(query: &str, text: &str) -> f32 {
    let (title, rest) = text.split_once('\n').unwrap_or((text, ""));
    let mut total = 0.0;
    let mut words = 0;
    for word in query.split_whitespace() {
        words += 1;
        let word: Vec<char> = word.to_lowercase().chars().collect();
        let best = (one(&word, title) * 3.0).max(exact(&word, rest));
        if best <= 0.0 {
            return 0.0;
        }
        total += best;
    }
    if words == 0 { 0.0 } else { total / words as f32 + 1.0 / (4.0 + title.chars().count() as f32) }
}

/// Body text only counts when the letters sit together; loose matches in long
/// text would match almost anything.
fn exact(word: &[char], text: &str) -> f32 {
    let needle: String = word.iter().collect();
    match text.to_lowercase().find(&needle) {
        Some(_) if word.len() > 1 => 0.8,
        _ => 0.0,
    }
}

fn one(word: &[char], text: &str) -> f32 {
    let raw: Vec<char> = text.chars().collect();
    let low: Vec<char> = raw.iter().map(|c| c.to_lowercase().next().unwrap_or(*c)).collect();
    let (n, m) = (word.len(), low.len());
    if n == 0 || n > m {
        return 0.0;
    }
    let starts = |j: usize| j == 0 || !raw[j - 1].is_alphanumeric() || (raw[j].is_uppercase() && raw[j - 1].is_lowercase());
    // best[j]: best score with the current letter landing exactly on j.
    let mut best = vec![f32::NEG_INFINITY; m];
    for (i, &c) in word.iter().enumerate() {
        let mut next = vec![f32::NEG_INFINITY; m];
        let mut before = f32::NEG_INFINITY; // best earlier landing, fading with distance
        for j in 0..m {
            if low[j] == c {
                let bonus = 1.0 + if starts(j) { 0.9 } else { 0.0 };
                next[j] = if i == 0 {
                    bonus
                } else {
                    let run = if j > 0 { best[j - 1] + 1.1 } else { f32::NEG_INFINITY };
                    bonus + run.max(before)
                };
            }
            if i > 0 {
                before = (before - 0.06).max(best[j] - 0.3);
            }
        }
        best = next;
    }
    let top = best.into_iter().fold(f32::NEG_INFINITY, f32::max);
    // 3 points a letter is a perfect run. Weak, scattered matches are noise.
    let quality = top / (n as f32 * 2.1);
    if quality < 0.55 { 0.0 } else { quality }
}

#[cfg(test)]
mod tests {
    use super::score;

    #[test]
    fn finds_and_orders() {
        let docs = ["Easy live wallpaper\nC windows desktop", "WallWorks\nprint on demand", "Notes on Rust\nborrowing walls"];
        let rank = |q: &str| {
            let mut r: Vec<_> = docs.iter().map(|d| (score(q, d), *d)).filter(|r| r.0 > 0.0).collect();
            r.sort_by(|a, b| b.0.total_cmp(&a.0));
            r.into_iter().map(|r| r.1.lines().next().unwrap()).collect::<Vec<_>>()
        };
        assert_eq!(rank("wall")[0], "WallWorks");
        assert_eq!(rank("wall").len(), 3, "body text counts too, last");
        assert_eq!(rank("elw"), ["Easy live wallpaper"], "initials work");
        assert_eq!(rank("live wallp"), ["Easy live wallpaper"]);
        assert_eq!(rank("rust notes"), ["Notes on Rust"], "any word order");
        assert!(rank("zzz").is_empty());
        assert!(rank("").is_empty());
        assert!(score("CAFÉ", "Café\n") > 0.0, "accents and capitals");
        assert_eq!(score("f", "Café\n"), 0.0, "one letter only matches at a word start");
    }
}
