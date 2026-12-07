"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent } from "react";
import { createPortal } from "react-dom";
import {
  BtnBold,
  BtnBulletList,
  BtnItalic,
  BtnNumberedList,
  BtnUnderline,
  Editor,
  EditorProvider,
  type ContentEditableEvent,
} from "react-simple-wysiwyg";
import { httpUrl, type TextStyle } from "../template-fields";

const markClass =
  "h-8 min-w-8 rounded-md border border-stone-300 bg-white px-2 text-sm font-medium text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 data-[active=true]:border-stone-900 data-[active=true]:bg-stone-900 data-[active=true]:text-white";

export function FieldEditor({
  value,
  style,
  line,
  label,
  focused,
  markSlot,
  onChange,
  onRejectStyle,
  onFocus,
  onBlur,
}: {
  value: string;
  style: TextStyle;
  line: "single" | "multi";
  label: string;
  focused: boolean;
  markSlot: HTMLElement | null;
  onChange: (value: string) => void;
  onRejectStyle: () => void;
  onFocus: (node: HTMLElement) => void;
  onBlur: (event: FocusEvent<HTMLElement>) => void;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRange = useRef<Range | null>(null);
  const accepted = useRef(value);
  const fittedStyle = useRef<TextStyle | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const onChangeRef = useRef(onChange);
  const onRejectRef = useRef(onRejectStyle);
  onChangeRef.current = onChange;
  onRejectRef.current = onRejectStyle;

  useEffect(() => {
    if (line !== "multi" || !focused) {
      return;
    }
    function onClick(event: MouseEvent) {
      const node = editorRef.current;
      const target = event.target;
      if (!node || !(target instanceof Element)) {
        return;
      }
      const link = target.closest("a");
      if (!link || !node.contains(link)) {
        return;
      }
      const href = httpUrl(link.getAttribute("href") ?? "");
      if (!href) {
        return;
      }
      event.preventDefault();
      window.open(href, "_blank", "noopener,noreferrer");
    }
    function remember() {
      const node = editorRef.current;
      const selection = window.getSelection();
      const anchor = selection?.anchorNode;
      if (
        !node ||
        !selection ||
        selection.isCollapsed ||
        selection.rangeCount < 1 ||
        !anchor ||
        !node.contains(anchor)
      ) {
        return;
      }
      savedRange.current = selection.getRangeAt(0).cloneRange();
    }
    remember();
    document.addEventListener("selectionchange", remember);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("selectionchange", remember);
      document.removeEventListener("click", onClick);
    };
  }, [focused, line]);

  useLayoutEffect(() => {
    const node = editorRef.current;
    if (!node) {
      return;
    }
    node.style.fontFamily = style.fontFamily;
    node.style.fontSize = `${style.fontSize}px`;
    node.style.color = style.color;
    node.style.textAlign = style.align;
  }, [style]);

  useLayoutEffect(() => {
    const node = editorRef.current;
    if (!node) {
      return;
    }
    if (!overflows(node)) {
      accepted.current = value;
      fittedStyle.current = style;
      return;
    }
    if (value !== accepted.current) {
      onChangeRef.current(accepted.current);
      return;
    }
    if (fittedStyle.current && !sameStyle(fittedStyle.current, style)) {
      onRejectRef.current();
    }
  }, [value, style]);

  return (
    <EditorProvider>
      <Editor
        ref={editorRef}
        value={value}
        aria-label={label}
        aria-multiline={line === "multi"}
        spellCheck
        onChange={(event: ContentEditableEvent) => onChange(event.target.value)}
        onFocus={(event) => onFocus(event.currentTarget)}
        onBlur={onBlur}
        onKeyDown={(event) => {
          if (line === "single" && event.key === "Enter") {
            event.preventDefault();
          }
        }}
        style={editorStyle(style, line)}
        containerProps={{
          className: "field-editor h-full min-h-0 w-full",
          style: {
            height: "100%",
            width: "100%",
            minHeight: 0,
            border: "none",
            borderRadius: 0,
            overflow: "hidden",
            background: "white",
          },
        }}
      />
      {focused && markSlot
        ? createPortal(
            <>
              <BtnBold className={markClass} />
              <BtnItalic className={markClass} />
              <BtnUnderline className={markClass} />
              {line === "multi" ? (
                <>
                  <BtnBulletList className={markClass} />
                  <BtnNumberedList className={markClass} />
                  {linkOpen ? (
                    <input
                      autoFocus
                      aria-label="Link URL"
                      placeholder="https://"
                      className="h-8 w-40 rounded-md border border-stone-300 bg-white px-2 text-sm text-stone-900"
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          const href = httpUrl(event.currentTarget.value);
                          const editor = editorRef.current;
                          const range = savedRange.current;
                          setLinkOpen(false);
                          if (!href || !editor || !range) {
                            return;
                          }
                          editor.focus();
                          const selection = window.getSelection();
                          if (!selection) {
                            return;
                          }
                          selection.removeAllRanges();
                          try {
                            selection.addRange(range);
                          } catch {
                            return;
                          }
                          document.execCommand("createLink", false, href);
                        }
                        if (event.key === "Escape") {
                          event.preventDefault();
                          setLinkOpen(false);
                        }
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      title="Link"
                      className={markClass}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        if (!savedRange.current) {
                          return;
                        }
                        setLinkOpen(true);
                      }}
                    >
                      Link
                    </button>
                  )}
                </>
              ) : null}
            </>,
            markSlot,
          )
        : null}
    </EditorProvider>
  );
}

function editorStyle(style: TextStyle, line: "single" | "multi"): CSSProperties {
  return {
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    color: style.color,
    textAlign: style.align,
    height: "100%",
    minHeight: 0,
    overflow: "hidden",
    boxSizing: "border-box",
    padding: line === "single" ? "0 4px" : "2px 4px",
    whiteSpace: line === "single" ? "nowrap" : "pre-wrap",
    overflowWrap: line === "single" ? "normal" : "anywhere",
    lineHeight: line === "single" ? 1 : 1.35,
    outline: "none",
  };
}

function overflows(node: HTMLElement): boolean {
  const computed = getComputedStyle(node);
  const innerWidth = node.clientWidth - numberPx(computed.paddingLeft) - numberPx(computed.paddingRight);
  const innerHeight = node.clientHeight - numberPx(computed.paddingTop) - numberPx(computed.paddingBottom);
  if (!(innerWidth > 0) || !(innerHeight > 0)) {
    return false;
  }
  if (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1) {
    return true;
  }
  const range = document.createRange();
  range.selectNodeContents(node);
  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    return false;
  }
  return rect.width > innerWidth + 1 || rect.height > innerHeight + 1;
}

function numberPx(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function sameStyle(left: TextStyle, right: TextStyle): boolean {
  return (
    left.fontFamily === right.fontFamily &&
    left.fontSize === right.fontSize &&
    left.color === right.color &&
    left.align === right.align
  );
}
