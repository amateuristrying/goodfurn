import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from "react";
import { useStudio, type ChatMessage } from "./store";
import { Logo } from "../ui/Logo";

function md(text: string) {
  const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const lines = esc.split("\n");
  let html = "", inList = false;
  for (const l of lines) {
    const li = l.match(/^\s*[-•*]\s+(.*)/) ?? l.match(/^\s*\d+[.)]\s+(.*)/);
    if (li) { if (!inList) { html += "<ul>"; inList = true; } html += `<li>${li[1]}</li>`; continue; }
    if (inList) { html += "</ul>"; inList = false; }
    html += l.trim() ? `<p>${l}</p>` : "";
  }
  if (inList) html += "</ul>";
  return html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/`([^`]+)`/g, "<code>$1</code>");
}

const TOOL_LABEL: Record<string, string> = {
  new_design: "new design", build_from_template: "build", add_parts: "add parts", update_parts: "update", move_parts: "move",
  remove_parts: "remove", array_parts: "repeat", set_material: "material", suggest_replies: "options",
};

function Bubble({ m, last }: { m: ChatMessage; last: boolean }) {
  const send = useStudio((s) => s.send);
  const busy = useStudio((s) => s.busy);
  const visibleTools = (m.tools ?? []).filter((t) => t.name !== "suggest_replies");
  return (
    <div className={`msg ${m.role}`}>
      {m.role === "assistant" && <div className="avatar"><Logo size={16} /></div>}
      <div className="msg-body">
        {m.images?.length ? <div className="msg-images">{m.images.map((src, i) => <img key={i} src={src} alt="reference" />)}</div> : null}
        {(m.text || m.pending) && (
          <div className="bubble">
            {m.text ? <div dangerouslySetInnerHTML={{ __html: md(m.text) }} /> : <span className="thinking"><i /><i /><i /> {visibleTools.length ? "Building" : "Thinking"}</span>}
          </div>
        )}
        {visibleTools.length > 0 && (
          <div className="tool-chips">
            {visibleTools.map((t) => (
              <span key={t.id} className={`tool-chip ${t.status}`} title={t.summary}>
                <span className="dot" />{TOOL_LABEL[t.name] ?? t.name}
                <em>{t.status === "running" ? "…" : t.status === "ok" ? "done" : "refused"}</em>
              </span>
            ))}
          </div>
        )}
        {m.error && <div className="msg-error">{m.error}</div>}
        {last && m.replies?.length && !busy ? (
          <div className="replies">{m.replies.map((r) => <button key={r} onClick={() => send(r)}>{r}</button>)}</div>
        ) : null}
      </div>
    </div>
  );
}

async function fileToImage(file: File): Promise<{ dataUrl: string; mediaType: string }> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
  const max = 1400;
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  return { dataUrl: c.toDataURL("image/jpeg", 0.86), mediaType: "image/jpeg" };
}

export default function Chat() {
  const messages = useStudio((s) => s.messages);
  const busy = useStudio((s) => s.busy);
  const send = useStudio((s) => s.send);
  const stop = useStudio((s) => s.stop);
  const mode = useStudio((s) => s.mode);
  const model = useStudio((s) => s.model);
  const edits = useStudio((s) => s.humanEdits);
  const [text, setText] = useState("");
  const [images, setImages] = useState<{ dataUrl: string; mediaType: string }[]>([]);
  const [drag, setDrag] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const ta = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [messages]);
  useEffect(() => { if (ta.current) { ta.current.style.height = "0px"; ta.current.style.height = Math.min(160, ta.current.scrollHeight) + "px"; } }, [text]);

  const addFiles = async (files: FileList | File[]) => {
    const imgs = [...files].filter((f) => f.type.startsWith("image/")).slice(0, 4 - images.length);
    const out = await Promise.all(imgs.map(fileToImage));
    setImages((p) => [...p, ...out].slice(0, 4));
  };
  const submit = () => {
    if (busy || (!text.trim() && !images.length)) return;
    send(text.trim(), images);
    setText(""); setImages([]);
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } };
  const onPaste = (e: ClipboardEvent) => { if (e.clipboardData.files.length) { e.preventDefault(); addFiles(e.clipboardData.files); } };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); };

  return (
    <aside className={`chat ${drag ? "drag" : ""}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}>
      <header className="chat-head">
        <a href="/" className="chat-brand"><Logo size={22} /><div><strong>GoodFurn Studio</strong><span className={`status ${mode}`}><i />{mode === "claude" ? `Claude · ${model ?? "connected"}` : mode === "workshop" ? "Workshop mode (offline planner)" : "Connecting…"}</span></div></a>
      </header>
      <div className="chat-scroll" ref={scroller}>
        <div className="session-label">Your design session</div>
        {messages.map((m, i) => <Bubble key={m.id} m={m} last={i === messages.length - 1} />)}
      </div>
      {edits.length > 0 && <div className="edits-note" title={edits.join("\n")}>✋ {edits.length} hand edit{edits.length > 1 ? "s" : ""} will be shared with your maker</div>}
      <div className="composer">
        {images.length > 0 && (
          <div className="attach-row">
            {images.map((im, i) => (
              <div className="attach" key={i}><img src={im.dataUrl} alt="" /><button onClick={() => setImages(images.filter((_, j) => j !== i))}>×</button></div>
            ))}
          </div>
        )}
        <div className="composer-row">
          <button className="icon-btn" title="Attach a photo or sketch" onClick={() => fileInput.current?.click()}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          </button>
          <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => e.target.files && addFiles(e.target.files)} />
          <textarea ref={ta} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} onPaste={onPaste} rows={1}
            placeholder={images.length ? "Tell me about this photo…" : "Describe it, or drop a photo…"} />
          {busy ? (
            <button className="send stop" onClick={stop} title="Stop"><span /></button>
          ) : (
            <button className="send" onClick={submit} disabled={!text.trim() && !images.length} title="Send">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
            </button>
          )}
        </div>
      </div>
      {drag && <div className="drop-hint">Drop a photo — I'll build it</div>}
    </aside>
  );
}
