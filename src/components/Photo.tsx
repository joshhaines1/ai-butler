import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useUser } from '@/app/session';
import { cx } from './ui';

/** Loads the photo only once it's near the screen. */
export function Photo({ id, size = 'thumb', alt = '', className, fit = 'cover' }: {
  id: string;
  size?: 'thumb' | 'full';
  alt?: string;
  className?: string;
  fit?: 'cover' | 'contain';
}) {
  const { user, api } = useUser();
  const frame = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setNear(true);
        observer.disconnect();
      }
    }, { rootMargin: '400px' });
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, []);

  const { data } = useQuery({
    queryKey: ['image', user.id, id, size],
    queryFn: () => api.images.get(id, size),
    enabled: near,
    staleTime: Infinity,
  });

  useEffect(() => {
    const element = image.current;
    if (!data || !element) return;
    const url = URL.createObjectURL(data);
    element.src = url;
    return () => {
      element.removeAttribute('src');
      // WebKit errors if a URL is revoked while it's still loading.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
  }, [data]);

  return (
    <div ref={frame} className={cx('overflow-hidden bg-white', className)}>
      {data && <img ref={image} alt={alt} decoding="async" className={cx('size-full', fit === 'cover' ? 'object-cover' : 'object-contain')} />}
    </div>
  );
}
