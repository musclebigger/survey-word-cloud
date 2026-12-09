import type { ReactNode } from 'react';

export function Brand({ children }: { children?: ReactNode }) {
  return (
    <div className="brand">
      <span className="mark" aria-hidden="true"><i /><i /><i /></span>
      Word Rise{children}
    </div>
  );
}
