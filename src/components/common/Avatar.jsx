import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  DEFAULT_AVATAR_URL,
  getAvatarDisplayUrl,
  isGoogleAvatarUrl,
  resolveAvatarSource,
} from '../../services/avatar';

export default function Avatar({
  src,
  alt = '',
  className = '',
  presenceStatus = null,
  measureLayoutWidth = false,
  ...props
}) {
  const imageRef = useRef(null);
  const source = resolveAvatarSource(src);
  const [displaySource, setDisplaySource] = useState(DEFAULT_AVATAR_URL);
  const [hasFailed, setHasFailed] = useState(false);

  useLayoutEffect(() => {
    setHasFailed(false);
    const renderedWidth = measureLayoutWidth
      ? imageRef.current?.offsetWidth || 0
      : imageRef.current?.getBoundingClientRect().width || 0;
    setDisplaySource(getAvatarDisplayUrl(source, renderedWidth));
  }, [source, className, measureLayoutWidth]);

  const currentSource = hasFailed ? DEFAULT_AVATAR_URL : displaySource;

  const image = (
    <img
      {...props}
      ref={imageRef}
      src={currentSource}
      alt={alt}
      referrerPolicy={isGoogleAvatarUrl(currentSource) ? 'no-referrer' : undefined}
      onError={() => {
        if (!hasFailed) setHasFailed(true);
      }}
      className={className}
    />
  );

  if (presenceStatus !== 'online' && presenceStatus !== 'offline') return image;

  return (
    <span className="relative inline-flex shrink-0">
      {image}
      <span
        className={`absolute bottom-0 right-0 h-4 w-4 rounded-full border-2 border-[#17181c] ${
          presenceStatus === 'online' ? 'bg-emerald-400' : 'bg-[#e66868]'
        }`}
        aria-hidden="true"
      />
    </span>
  )
}
