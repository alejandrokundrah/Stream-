import { forwardRef, type SVGProps } from "react";

/** Four circles in a grid: the Home icon on desktop and TV. */
export const HomeGridIcon = forwardRef<SVGSVGElement, SVGProps<SVGSVGElement>>(
  ({ className = "size-5", strokeWidth = 2.5, ...props }, ref) => (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      <circle cx="17.5" cy="17.5" r="3.5" />
      <circle cx="17.5" cy="6.5" r="3.5" />
      <circle cx="6.5" cy="17.5" r="3.5" />
      <circle cx="6.5" cy="6.5" r="3.5" />
    </svg>
  ),
);

HomeGridIcon.displayName = "HomeGridIcon";
