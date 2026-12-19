"use client";

import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

interface MathTextProps {
  text: string;
  className?: string;
  inline?: boolean;
}

/**
 * Normalizes \(...\) and \[...\] to $...$ and $$...$$ so remark-math renders all 4 LaTeX delimiters.
 */
function normalizeMathDelimiters(input: string): string {
  if (!input) return "";
  return input
    .replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner) => `$$${inner}$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner) => `$${inner}$`);
}

export function MathText({ text, className = "", inline = false }: MathTextProps) {
  const normalized = normalizeMathDelimiters(text);

  return (
    <div className={`math-text leading-relaxed ${inline ? "inline" : ""} ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          p: ({ children }) =>
            inline ? <span>{children}</span> : <p className="mb-1.5 last:mb-0">{children}</p>,
          code: ({ children }) => (
            <code className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 font-mono text-[0.9em]">
              {children}
            </code>
          ),
        }}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}
