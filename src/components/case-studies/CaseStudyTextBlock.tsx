"use client";

import { BODY_CLASS } from "@/components/ui/typography";
import { useMemo } from "react";
import { sanitizeRichHtml } from "@/lib/cms/sanitize-rich-html.client";

interface CaseStudyTextBlockProps {
  label: string;
  body: string;
  className?: string;
}

function isHtml(value: string) {
  return /<\/?[a-z][\s\S]*>/i.test(value);
}

export function CaseStudyTextBlock({
  label,
  body,
  className,
}: CaseStudyTextBlockProps) {
  const html = useMemo(
    () => (isHtml(body) ? sanitizeRichHtml(body) : ""),
    [body]
  );

  if (!body?.trim()) return null;

  return (
    <div className={className}>
      <h2 className="font-body text-sm font-semibold tracking-[0.04em] text-oboya-green">
        {label}
      </h2>
      {html ? (
        <div
          className={`${BODY_CLASS} rich-text-content mt-3 max-w-none text-oboya-blue-dark [&_p]:mb-4 [&_p:last-child]:mb-0`}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <div className={`${BODY_CLASS} mt-3 space-y-4 text-oboya-blue-dark`}>
          {body
            .split(/\n\n+/)
            .map((paragraph) => paragraph.trim())
            .filter(Boolean)
            .map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
        </div>
      )}
    </div>
  );
}
