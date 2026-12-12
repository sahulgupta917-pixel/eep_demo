// The app's logo: one icon, used in the sidebar, the full-report header, the login page
// and (drawn from the same shapes) the browser-tab icon in app/icon.tsx.
import { Warehouse } from "lucide-react";

/** the logo picture (public/logo.png): the gradient tile with the warehouse on it */
export function BrandLogo({ size = 36, className = "" }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo.png"
      alt=""
      width={size}
      height={size}
      className={`shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
      draggable={false}
    />
  );
}

export default function BrandIcon({ size = 18, className }: { size?: number; className?: string }) {
  return <Warehouse size={size} className={className} aria-hidden />;
}

/** the same icon's shapes (lucide "warehouse", 24×24), for places that can't render a React icon */
export const BRAND_ICON_PATHS = [
  "M18 21V10a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1v11",
  "M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 1.132-1.803l7.95-3.974a2 2 0 0 1 1.837 0l7.948 3.974A2 2 0 0 1 22 8z",
  "M6 13h12",
  "M6 17h12",
];
