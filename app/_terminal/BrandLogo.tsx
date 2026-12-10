"use client";

import Link from "next/link";

/**
 * Modular institutional brand mark for ammosync.co.za.
 * Swap the SVG inside `.term-brand-icon` when the custom logo icon asset arrives.
 */
export function BrandLogo({ href }: { href: string }) {
  return (
    <Link href={href} className="term-brand" aria-label="AmmoSync home">
      <span className="term-brand-icon" aria-hidden="true">
        <svg
          width="20"
          height="20"
          viewBox="0 0 20 20"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect
            x="0.75"
            y="0.75"
            width="18.5"
            height="18.5"
            stroke="#4A5C6A"
            strokeWidth="1.25"
          />
          <path
            d="M5.5 14.25L10 5.25L14.5 14.25M7.2 11.25H12.8"
            stroke="#CCD0CF"
            strokeWidth="1.4"
            strokeLinecap="square"
            strokeLinejoin="miter"
          />
        </svg>
      </span>
      <span className="term-brand-wordmark">AMMOSYNC</span>
      <span className="term-brand-domain">ammosync.co.za</span>
    </Link>
  );
}
