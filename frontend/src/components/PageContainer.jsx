import { createElement } from "react";
const PageContainer = ({ children, className = "", as = "div", flush = false, ...props }) =>
  createElement(as, { className: `${flush ? "w-full" : "page-container py-5 sm:py-6"} ${className}`, ...props }, children);
export default PageContainer;
