import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { Copy, Check } from 'lucide-react';

interface AcademicMarkdownProps {
  content: string;
  isUser?: boolean;
}

/**
 * Normalizes LaTeX math delimiters so both \[...\] / \(...\) and $$...$$ / $...$
 * are rendered seamlessly by remark-math + rehype-katex, just like ChatGPT & Gemini.
 */
export function normalizeAcademicMarkdown(raw: string): string {
  if (!raw) return '';
  return raw
    // Convert \[ ... \] block math into $$ ... $$
    .replace(/\\\[([\s\S]*?)\\\]/g, (_match, expr) => `\n$$\n${expr.trim()}\n$$\n`)
    // Convert \( ... \) inline math into $ ... $
    .replace(/\\\(([\s\S]*?)\\\)/g, (_match, expr) => `$${expr.trim()}$`);
}

const CodeBlockWithCopy: React.FC<{ codeText: string; language?: string }> = ({
  codeText,
  language,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(codeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-[#E0E5ED] bg-[#0F2442] text-white">
      <div className="px-3.5 py-1.5 bg-[#19385E] border-b border-white/10 flex items-center justify-between text-[11px] text-[#D6E0ED]">
        <span className="font-mono uppercase tracking-wider">
          {language || 'code / algorithme'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-[#A6DEE3] hover:text-white cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3" /> Copié
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" /> Copier
            </>
          )}
        </button>
      </div>
      <pre className="p-3.5 text-xs font-mono leading-relaxed overflow-x-auto text-[#F5F7FA]">
        <code>{codeText}</code>
      </pre>
    </div>
  );
};

export const AcademicMarkdown: React.FC<AcademicMarkdownProps> = ({
  content,
  isUser = false,
}) => {
  const normalizedContent = normalizeAcademicMarkdown(content);

  if (isUser) {
    return (
      <div className="text-sm leading-relaxed whitespace-pre-line text-white">
        {content}
      </div>
    );
  }

  return (
    <div className="academic-markdown text-sm leading-relaxed text-[#0F2442] space-y-2.5 overflow-x-auto">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          h1: ({ children }) => (
            <h1 className="text-lg font-bold text-[#0F2442] mt-4 mb-1.5 pb-1 border-b border-[#E0E5ED]">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-base font-bold text-[#0F2442] mt-3.5 mb-1.5">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-sm font-bold text-[#1F5294] mt-3 mb-1">
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#0F2442] mt-2.5 mb-1">
              {children}
            </h4>
          ),
          p: ({ children }) => (
            <p className="text-sm leading-relaxed text-[#0F2442] my-1.5">
              {children}
            </p>
          ),
          strong: ({ children }) => (
            <strong className="font-bold text-[#0F2442]">{children}</strong>
          ),
          em: ({ children }) => (
            <em className="italic text-[#19385E]">{children}</em>
          ),
          ul: ({ children }) => (
            <ul className="list-disc pl-5 space-y-1.5 my-2 text-sm text-[#0F2442] marker:text-[#1F5294]">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-5 space-y-1.5 my-2 text-sm text-[#0F2442] marker:font-semibold marker:text-[#1F5294]">
              {children}
            </ol>
          ),
          li: ({ children }) => (
            <li className="leading-relaxed pl-0.5">{children}</li>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-3 border-[#1F5294] bg-white pl-3.5 py-2 pr-3 my-2.5 rounded-r-lg text-xs sm:text-sm text-[#19385E] italic">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-3 border-[#E0E5ED]" />,
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-xl border border-[#E0E5ED] bg-white">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-[#E8F2FA] text-[#0F2442] border-b border-[#E0E5ED]">
              {children}
            </thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-[#E0E5ED]">{children}</tbody>
          ),
          tr: ({ children }) => (
            <tr className="hover:bg-[#F5F7FA]/70 transition-colors">{children}</tr>
          ),
          th: ({ children }) => (
            <th className="px-3.5 py-2.5 font-bold text-xs text-[#0F2442]">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-3.5 py-2 text-xs text-[#0F2442] align-top">
              {children}
            </td>
          ),
          code: ({ className, children, ...props }) => {
            const match = /language-(\w+)/.exec(className || '');
            const text = String(children).replace(/\n$/, '');
            const isBlock = Boolean(match) || text.includes('\n');

            if (isBlock) {
              return (
                <CodeBlockWithCopy
                  codeText={text}
                  language={match ? match[1] : undefined}
                />
              );
            }

            return (
              <code
                className="px-1.5 py-0.5 rounded-md bg-white border border-[#E0E5ED] font-mono text-xs text-[#1F5294]"
                {...props}
              >
                {children}
              </code>
            );
          },
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#1F5294] font-semibold underline hover:text-[#19385E]"
            >
              {children}
            </a>
          ),
        }}
      >
        {normalizedContent}
      </ReactMarkdown>
    </div>
  );
};
