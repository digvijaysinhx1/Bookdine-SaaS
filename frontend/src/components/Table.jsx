export const ResponsiveTable = ({ children, className = "", ...props }) => (
  <div className={`w-full overflow-x-auto rounded-card border border-border ${className}`} {...props}>{children}</div>
);
export const Table = ({ children, className = "", ...props }) => (
  <table className={`w-full border-collapse text-left text-sm ${className}`} {...props}>{children}</table>
);
export const TableHeader = ({ children, className = "", ...props }) => (
  <thead className={`bg-surface-muted text-xs font-semibold text-text-secondary ${className}`} {...props}>{children}</thead>
);
export const TableCaption = ({ children, className = "" }) => (
  <caption className={`px-4 py-3 text-left text-sm text-text-secondary ${className}`}>{children}</caption>
);
export const TableBody = ({ children, className = "", ...props }) => (
  <tbody className={`divide-y divide-border ${className}`} {...props}>{children}</tbody>
);
export const TableRow = ({ children, className = "", interactive = false, ...props }) => (
  <tr className={`${interactive ? "transition-colors hover:bg-surface-muted/70" : ""} ${className}`} {...props}>{children}</tr>
);
export const TableHead = ({ children, className = "", ...props }) => (
  <th scope="col" className={`whitespace-nowrap px-4 py-3 text-left font-semibold ${className}`} {...props}>{children}</th>
);
export const TableCell = ({ children, className = "", ...props }) => (
  <td className={`px-4 py-3 align-middle text-text-primary ${className}`} {...props}>{children}</td>
);
export const TableEmpty = ({ children = "No records found.", colSpan = 1, className = "" }) => (
  <tr><td colSpan={colSpan} className={`px-4 py-10 text-center text-sm text-text-secondary ${className}`}>{children}</td></tr>
);
const TableRoot = Table;
export default TableRoot;
