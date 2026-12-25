"use client";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import Image from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extension-placeholder";
import { TableKit } from "@tiptap/extension-table";
import { type Editor, EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { common, createLowlight } from "lowlight";
import { useRef, useState } from "react";
import { upload } from "./tools";

const lowlight = createLowlight(common);

async function addPictures(editor: Editor, files: File[]) {
  for (const f of files.filter((x) => x.type.startsWith("image/"))) {
    const name = await upload(f);
    if (name) editor.chain().focus().setImage({ src: `/x/media/${name}`, alt: "" }).run();
  }
}

/** The writing area. Paste or drop a picture and it uploads itself. */
export function Rich({ html, onChange }: { html: string; onChange: (html: string) => void }) {
  const editor = useEditor({
    immediatelyRender: false,
    content: html,
    extensions: [
      StarterKit.configure({ codeBlock: false, heading: { levels: [2, 3, 4] }, link: { openOnClick: false, defaultProtocol: "https", protocols: ["mailto"] } }),
      CodeBlockLowlight.configure({ lowlight }),
      Image.configure({ inline: true }),
      TableKit.configure({ table: { resizable: false } }),
      Placeholder.configure({ placeholder: "Start writing. Paste or drop pictures anywhere." }),
    ],
    editorProps: {
      attributes: { class: "prose", "aria-label": "Page text", role: "textbox", "aria-multiline": "true" },
      handlePaste: (_, e) => {
        const files = [...(e.clipboardData?.files ?? [])];
        if (!files.some((f) => f.type.startsWith("image/")) || e.clipboardData?.getData("text/html")) return false;
        void addPictures(editor!, files);
        return true;
      },
      handleDrop: (_, e, __, moved) => {
        const files = [...(e.dataTransfer?.files ?? [])];
        if (moved || !files.length) return false;
        e.preventDefault();
        void addPictures(editor!, files);
        return true;
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.getHTML()),
  });
  return <div className="rich">{editor && <Bar editor={editor} />}<EditorContent editor={editor} /></div>;
}

function Bar({ editor }: { editor: Editor }) {
  const file = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState<string | null>(null);
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"), italic: e.isActive("italic"), h2: e.isActive("heading", { level: 2 }), h3: e.isActive("heading", { level: 3 }), ul: e.isActive("bulletList"), ol: e.isActive("orderedList"),
      quote: e.isActive("blockquote"), code: e.isActive("code"), block: e.isActive("codeBlock"), link: e.isActive("link"), lang: (e.getAttributes("codeBlock").language as string | null) ?? "", undo: e.can().undo(), redo: e.can().redo(),
    }),
  });
  const c = () => editor.chain().focus();
  const b = (name: string, face: React.ReactNode, active: boolean, go: () => void, disabled = false) => (
    <button type="button" title={name} aria-label={name} aria-pressed={active} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={go}>{face}</button>
  );
  return (
    <div className="bar-tools" role="toolbar" aria-label="Formatting">
      {b("H2, heading", "H2", on.h2, () => c().toggleHeading({ level: 2 }).run())}
      {b("H3, smaller heading", "H3", on.h3, () => c().toggleHeading({ level: 3 }).run())}
      {b("Bold (Ctrl B)", <b>B</b>, on.bold, () => c().toggleBold().run())}
      {b("Italic (Ctrl I)", <i>I</i>, on.italic, () => c().toggleItalic().run())}
      {b("Link", "Link", on.link, () => setLink(link === null ? (editor.getAttributes("link").href ?? "") : null))}
      {b("Bullet list", "• List", on.ul, () => c().toggleBulletList().run())}
      {b("1. List, numbered", "1. List", on.ol, () => c().toggleOrderedList().run())}
      {b("Quote", "Quote", on.quote, () => c().toggleBlockquote().run())}
      {b("Inline code", <code>x</code>, on.code, () => c().toggleCode().run())}
      {b("Code block", "Code", on.block, () => c().toggleCodeBlock().run())}
      {on.block && (
        <select className="input" aria-label="Code language" value={on.lang} onChange={(e) => c().updateAttributes("codeBlock", { language: e.target.value || null }).run()}>
          <option value="">Plain text</option>
          {lowlight.listLanguages().sort().map((l) => <option key={l}>{l}</option>)}
        </select>
      )}
      {b("Picture", "Picture", false, () => file.current?.click())}
      {b("Table", "Table", false, () => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}
      {b("Line", "Line", false, () => c().setHorizontalRule().run())}
      {b("Undo (Ctrl Z)", "Undo", false, () => c().undo().run(), !on.undo)}
      {b("Redo", "Redo", false, () => c().redo().run(), !on.redo)}
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { void addPictures(editor, [...(e.target.files ?? [])]); e.target.value = ""; }} />
      {link !== null && (
        <div className="inline">
          <input
            className="input" autoFocus value={link} placeholder="https://" aria-label="Link address" onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } if (e.key === "Escape") setLink(null); }}
          />
          <button type="button" className="btn small" onClick={apply}>{link ? "Set link" : "Remove link"}</button>
        </div>
      )}
    </div>
  );
  function apply() {
    const href = link!.trim();
    if (!href) c().extendMarkRange("link").unsetLink().run();
    else {
      const full = /^(https?:|mailto:|\/|#)/.test(href) ? href : `https://${href}`;
      if (editor.state.selection.empty && !editor.isActive("link")) c().insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href: full } }] }).run();
      else c().extendMarkRange("link").setLink({ href: full }).run();
    }
    setLink(null);
  }
}
