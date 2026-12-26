import * as React from "react";

/** Authored paths; no runtime icon-library dependency. */
const iconMeta = {
  "market-index": {
    "label": "주가지수",
    "category": "indices"
  },
  "dollar-index": {
    "label": "달러 지수",
    "category": "fx"
  },
  "chevron-right": {
    "label": "상세 이동",
    "category": "utility"
  },
  "share": {
    "label": "공유",
    "category": "utility"
  }
} as const;

export type OrneIconName = keyof typeof iconMeta;
export type OrneIconCategory = (typeof iconMeta)[OrneIconName]["category"];

/** The badge category of an authored icon, or null when the name is not one of them. */
export function orneIconCategory(name: string): OrneIconCategory | null {
  return Object.hasOwn(iconMeta, name) ? iconMeta[name as OrneIconName].category : null;
}

const paths: Record<OrneIconName, React.ReactNode> = {
  "market-index": React.createElement(React.Fragment, null,
    React.createElement("path", {"key": "0", "d": "M5 17L9 12L13 14L19 6V20H5Z", "fill": "currentColor", "fillOpacity": ".12", "stroke": "none"}),
    React.createElement("path", {"key": "1", "d": "M3 4V21H21M6 16L10 11L14 13.5L20 5.5"})),
  "dollar-index": React.createElement(React.Fragment, null,
    React.createElement("path", {"key": "0", "d": "M16.8 5.3C14.6 3 6.5 3.4 6.5 7.5C6.5 13 17.5 9.6 17.5 15.8C17.5 20.3 9.5 21 6 18M12 2V22"}),
    React.createElement("path", {"key": "1", "d": "M18 4H21M18 7H20", "opacity": ".3"})),
  "chevron-right": React.createElement(React.Fragment, null,
    React.createElement("path", {"key": "0", "d": "M9 5L16 12L9 19"})),
  "share": React.createElement(React.Fragment, null,
    React.createElement("path", {"key": "0", "d": "M12 15V2M7.5 6.5L12 2L16.5 6.5M7 10H4V22H20V10H17"}))
};

interface OrneIconProps extends Omit<React.SVGProps<SVGSVGElement>, "children" | "name"> {
  name: OrneIconName;
  size?: number | string;
  label?: string;
}

/** When the adjacent text names the icon, leave label unset: decorative SVG. */
export function OrneIcon({
  name, size = 24, label, color = "currentColor", strokeWidth = 1.75, ...props
}: OrneIconProps) {
  const accessibleName = label ?? props["aria-label"];
  return React.createElement("svg", {
    ...props,
    xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24",
    width: size, height: size, fill: "none", stroke: "currentColor",
    color, strokeWidth, strokeLinecap: "round", strokeLinejoin: "round",
    focusable: false,
    role: accessibleName ? "img" : undefined,
    "aria-label": accessibleName,
    "aria-hidden": accessibleName ? undefined : true,
  }, paths[name]);
}

interface OrneBadgeProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, "children"> {
  name: OrneIconName;
  size?: number;
  glyphSize?: number;
  label?: string;
  theme?: "light" | "dark";
}

/** Import orne-icons.css once. Inherit your app's [data-theme] or .dark. */
export function OrneBadge({
  name, size = 28, glyphSize = 18, label, theme,
  className = "", style, ...props
}: OrneBadgeProps) {
  return React.createElement("span", {
    ...props,
    className: `orne-icon-badge ${className}`.trim(),
    "data-category": iconMeta[name].category,
    "data-orne-theme": theme,
    style: { width: size, height: size, borderRadius: Math.round(size * 0.31), ...style },
  }, React.createElement(OrneIcon, { name, size: glyphSize, label }));
}
