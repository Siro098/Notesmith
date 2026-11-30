import { useEffect, useState } from 'react';

export interface ViewportInfo {
  width: number;
  height: number;
  isPhone: boolean;
  isCompact: boolean;
}

function readViewport(): ViewportInfo {
  const width = Math.round(window.visualViewport?.width ?? window.innerWidth);
  const height = Math.round(window.visualViewport?.height ?? window.innerHeight);
  return {
    width,
    height,
    isPhone: width < 640,
    isCompact: width < 920,
  };
}

export function useViewport(): ViewportInfo {
  const [vp, setVp] = useState<ViewportInfo>(() => readViewport());

  useEffect(() => {
    const handleResize = () => {
      setVp(readViewport());
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
    };
  }, []);

  return vp;
}
