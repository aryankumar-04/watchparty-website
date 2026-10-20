import React, { useState, useRef, useEffect } from 'react';

/**
 * Reusable "Coming soon" popover tooltip with centered arrow pointing at trigger.
 * Handles hover (desktop) and click/tap (mobile/touch), dismisses on outside click and Escape.
 */
export default function ComingSoonPopover({ children, className = '' }) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={`relative inline-flex items-center ${className}`}
      onMouseEnter={() => setIsOpen(true)}
      onMouseLeave={() => setIsOpen(false)}
    >
      <div
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsOpen((prev) => !prev);
        }}
        className="inline-flex"
      >
        {children}
      </div>

      {isOpen && (
        <div
          role="tooltip"
          className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 z-50 px-3 py-1.5 bg-[#121316] text-white text-xs font-medium rounded-md shadow-2xl border border-white/10 whitespace-nowrap pointer-events-none animate-in fade-in zoom-in-95"
        >
          This feature is coming soon.
          {/* Centered arrow pointing down */}
          <div className="absolute top-full left-1/2 -translate-x-1/2 w-0 h-0 border-x-4 border-x-transparent border-t-4 border-t-[#121316]" />
        </div>
      )}
    </div>
  );
}
