import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

interface MathTextProps {
  text: string;
  className?: string;
}

function normalizeMathSpacing(raw: string): string {
  if (!raw) return '';
  let out = String(raw);
  out = out.replace(/([^\s(\[>])(\$[^$]+\$)/g, '$1 $2');
  out = out.replace(/(\$[^$]+\$)([^\s.,;:?!)\]<\-])/g, '$1 $2');
  return out;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const MathText: React.FC<MathTextProps> = ({ text, className = '' }) => {
  const html = useMemo(() => {
    const safe = normalizeMathSpacing(text);
    const parts = safe.split(/(\$\$[\s\S]+?\$\$|\$[^$]+?\$)/g);
    return parts
      .map((part) => {
        if (part.startsWith('$$') && part.endsWith('$$')) {
          const tex = part.slice(2, -2).trim();
          try {
            return katex.renderToString(tex, {
              displayMode: true,
              throwOnError: false,
              strict: false,
            });
          } catch {
            return escapeHtml(part);
          }
        }
        if (part.startsWith('$') && part.endsWith('$')) {
          const tex = part.slice(1, -1).trim();
          try {
            return katex.renderToString(tex, {
              displayMode: false,
              throwOnError: false,
              strict: false,
            });
          } catch {
            return escapeHtml(part);
          }
        }
        return escapeHtml(part).replace(/\n/g, '<br />');
      })
      .join('');
  }, [text]);

  return (
    <span
      className={`math-text leading-relaxed ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
