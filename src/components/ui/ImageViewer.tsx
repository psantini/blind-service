'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';

interface ImageViewerProps {
  src: string;
  alt: string;
  /** Classes for the thumbnail image. */
  thumbClassName?: string;
  thumbWidth: number;
  thumbHeight: number;
}

/**
 * A thumbnail that opens the image large in a pop-up viewer.
 *
 * Built on the native <dialog>, so the browser handles Esc, focus and the
 * backdrop. Clicking outside the image closes it. The large view is resized by
 * next/image to fit the screen; "Open original" links to the full upload.
 * The large image is only created once the viewer opens, so it costs nothing
 * unless someone taps the photo.
 */
export function ImageViewer({ src, alt, thumbClassName, thumbWidth, thumbHeight }: ImageViewerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  function open() {
    setIsOpen(true);
    dialogRef.current?.showModal();
  }

  function close() {
    dialogRef.current?.close();
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label={`View larger: ${alt}`}
        className="group relative block cursor-zoom-in rounded outline-none focus-visible:ring-2 focus-visible:ring-amber"
      >
        <Image src={src} alt={alt} width={thumbWidth} height={thumbHeight} className={thumbClassName} />
        <span
          aria-hidden="true"
          className="absolute bottom-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white opacity-80 transition-opacity group-hover:opacity-100"
        >
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.75">
            <circle cx="7" cy="7" r="4.5" />
            <path d="M10.5 10.5 14 14M7 5v4M5 7h4" />
          </svg>
        </span>
      </button>

      <dialog
        ref={dialogRef}
        aria-label={alt}
        // A click on the dialog element itself (not its contents) is a click on the backdrop
        onClick={e => { if (e.target === e.currentTarget) close(); }}
        onClose={() => setIsOpen(false)}
        className="m-auto max-h-none max-w-none bg-transparent p-0 backdrop:bg-black/85"
      >
        <div className="relative flex flex-col items-center gap-3 p-4" onClick={e => { if (e.target === e.currentTarget) close(); }}>
          {isOpen && (
            <>
              {!loaded && <p className="py-24 text-sm text-white/70" role="status">Loading…</p>}
              <Image
                src={src}
                alt={alt}
                width={1600}
                height={1600}
                sizes="95vw"
                loading="eager"
                onLoad={() => setLoaded(true)}
                className={`h-auto max-h-[80vh] w-auto max-w-[92vw] rounded-lg object-contain ${loaded ? '' : 'hidden'}`}
              />
            </>
          )}
          <div className="flex items-center gap-3">
            <a
              href={src}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full bg-white/10 px-4 py-2 text-sm text-white outline-none hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-amber"
            >
              Open original
            </a>
            <button
              type="button"
              onClick={close}
              autoFocus
              className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black outline-none hover:bg-white/90 focus-visible:ring-2 focus-visible:ring-amber"
            >
              Close
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
