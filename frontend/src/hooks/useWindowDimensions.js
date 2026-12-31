import { useState, useEffect } from 'react';

function getScrollbarWidth() {
  // Creating invisible container
  const outer = document.createElement('div');
  outer.style.visibility = 'hidden';
  outer.style.overflow = 'scroll'; // forcing scrollbar to appear
  outer.style.msOverflowStyle = 'scrollbar'; // needed for WinJS apps
  document.body.appendChild(outer);

  // Creating inner element and placing it in the container
  const inner = document.createElement('div');
  outer.appendChild(inner);

  // Calculating difference between container's full width and the child width
  const scrollbarWidth = outer.offsetWidth - inner.offsetWidth;

  // Removing temporary elements from the DOM
  outer.parentNode.removeChild(outer);

  return scrollbarWidth;
}

const scrollBarWidth = getScrollbarWidth();

function getWindowDimensions() {
  const { innerHeight: height } = window;
  const width = document.body.offsetWidth - scrollBarWidth;
  return {
    width,
    height,
  };
}

export default function useWindowDimensions() {
  const [windowDimensions, setWindowDimensions] = useState(getWindowDimensions());

  useEffect(() => {
    let frame;
    function handleResize() {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = undefined;
        const next = getWindowDimensions();
        setWindowDimensions((current) =>
          current.width === next.width && current.height === next.height ? current : next,
        );
      });
    }

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return windowDimensions;
}
