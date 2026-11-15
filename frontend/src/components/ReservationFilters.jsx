import Input from "./Input.jsx";
import Select from "./Select.jsx";

const ReservationFilters = ({ filters, onFilterChange }) => (
  <section
    aria-label="Filter reservations"
    className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:grid-cols-2 xl:grid-cols-4"
  >
    <Input
      id="reservation-search"
      label="Search reservations"
      type="search"
      value={filters.search}
      onChange={(event) => onFilterChange("search", event.target.value)}
      placeholder="Guest, phone, email or booking ID"
    />
    <Input
      id="reservation-date-filter"
      label="Date"
      type="date"
      value={filters.date}
      onChange={(event) => onFilterChange("date", event.target.value)}
    />
    <Select
      id="reservation-status-filter"
      label="Status"
      value={filters.status}
      onChange={(event) => onFilterChange("status", event.target.value)}
    >
      <option value="">All statuses</option>
      <option value="PENDING">Pending</option>
      <option value="CONFIRMED">Confirmed</option>
      <option value="SEATED">Seated</option>
      <option value="COMPLETED">Completed</option>
      <option value="CANCELLED">Cancelled</option>
      <option value="NO_SHOW">No show</option>
    </Select>
    <Select
      id="reservation-source-filter"
      label="Booking source"
      value={filters.source}
      onChange={(event) => onFilterChange("source", event.target.value)}
    >
      <option value="">All sources</option>
      <option value="online">Online</option>
      <option value="walk_in">Walk in</option>
    </Select>
    <Input
      id="reservation-guests-filter"
      label="Guest count"
      type="number"
      min="1"
      value={filters.guests}
      onChange={(event) => onFilterChange("guests", event.target.value)}
      placeholder="Any party size"
    />
    <Input
      id="reservation-table-filter"
      label="Table"
      value={filters.table}
      onChange={(event) => onFilterChange("table", event.target.value)}
      placeholder="Table number"
    />
    <Select
      id="reservation-sort"
      label="Sort by"
      value={filters.sort}
      onChange={(event) => onFilterChange("sort", event.target.value)}
    >
      <option value="earliest">Earliest first</option>
      <option value="latest">Latest first</option>
      {/* <option value="earliest">Earliest reservation</option>
      <option value="latest">Latest reservation</option> */}
      <option value="recently_created">Recently created</option>
      <option value="oldest_created">Oldest created</option>
    </Select>
  </section>
);
export default ReservationFilters;
