/**
 * LogoPlate — a logo on the plate its own pixels ask for (useLogoPlate):
 * dark mark → light plate, light/negative mark → dark plate, unknown →
 * checkerboard. The plate is the frame; nothing else wraps it.
 */
import React, { useState } from 'react';
import { cn } from '@/lib/utils';
import { useLogoPlate, LOGO_PLATE_CLASS, logoPlateStyle } from '@/components/brand/useLogoPlate';

interface LogoPlateProps {
  url: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  /** Called when the image fails, so the parent can drop the tile. */
  onError?: () => void;
}

export const LogoPlate: React.FC<LogoPlateProps> = ({
  url,
  alt,
  className,
  imgClassName,
  onError,
}) => {
  const plate = useLogoPlate(url);
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <div
      className={cn(
        'flex items-center justify-center overflow-hidden rounded-md border',
        LOGO_PLATE_CLASS[plate],
        className
      )}
      style={logoPlateStyle(plate)}
    >
      <img
        src={url}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => {
          setFailed(true);
          onError?.();
        }}
        className={cn('max-h-full max-w-full object-contain', imgClassName)}
      />
    </div>
  );
};
