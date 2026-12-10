import React, {cloneElement, useEffect, useRef, useState} from "react";
import "./Reveal.scss";

// Keep the existing reveal effects without the unmaintained React 16 library
// or adding wrapper elements that could change flex/grid layout.
function Reveal({
  children,
  left,
  right,
  distance = "20px",
  duration = 1000,
  slide
}) {
  const element = useRef(null);
  const [visible, setVisible] = useState(
    () =>
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );

  useEffect(() => {
    if (visible || !element.current) return undefined;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    });
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [visible]);

  const offset = slide ? "100%" : distance;
  return cloneElement(children, {
    ref: element,
    className: [
      children.props.className,
      "portfolio-reveal",
      visible && "portfolio-reveal-visible"
    ]
      .filter(Boolean)
      .join(" "),
    style: {
      ...children.props.style,
      "--reveal-x": left ? `-${offset}` : right ? offset : "0px",
      "--reveal-y": left || right ? "0px" : offset,
      "--reveal-duration": `${duration}ms`,
      "--reveal-opacity": slide ? 1 : 0
    }
  });
}

export function Fade(props) {
  return <Reveal {...props} />;
}

export function Slide(props) {
  return <Reveal {...props} slide />;
}
