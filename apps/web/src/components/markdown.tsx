'use client';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
export function Markdown({ children }: { children: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        skipHtml
        urlTransform={(url) =>
          /^(https?:\/\/|mailto:|#)/i.test(url) ? url : ''
        }
        components={{
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
            >
              {children}
            </a>
          ),
          img: ({ alt }) => (
            <span>{alt ? `[Image: ${alt}]` : '[Image omitted]'}</span>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
