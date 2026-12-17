import type { ReactNode } from 'react';

interface PageHeaderProps {
  eyebrow: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
}

export function PageHeader({ eyebrow, title, subtitle, right }: PageHeaderProps) {
  return (
    <div className="au-page-header">
      <div>
        <div className="au-eyebrow">{eyebrow}</div>
        <h1 className="au-page-title">{title}</h1>
        {subtitle && <p className="au-page-sub">{subtitle}</p>}
      </div>
      {right && <div>{right}</div>}
    </div>
  );
}
