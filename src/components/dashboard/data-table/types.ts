import type * as React from 'react'
import type {
  ColumnDef,
  ColumnFiltersState,
  RowData,
} from '@tanstack/react-table'

declare module '@tanstack/react-table' {
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Extra classes for this column's header and body cells, e.g. to pin
     *  an actions column to the right edge while the rest scrolls. */
    className?: string
  }
}

export interface FilterConfig {
  column: string
  placeholder: string
  label?: string
  type?: 'text' | 'select' | 'combobox'
  options?: Array<{ label: string; value: string }>
  emptyText?: string
}

type WithDatePicker<TData> = {
  showDatePicker: true
  dateField: keyof TData
  datePickerExtras?: React.ReactNode
}

type WithoutDatePicker = {
  showDatePicker?: false
  dateField?: never
  datePickerExtras?: never
}

type BaseProps<TData, TValue> = {
  columns: ColumnDef<TData, TValue>[]
  data: TData[]
  tableTitle?: string
  pgSize?: number
  filters?: FilterConfig[]
  /** Initial column filter values, e.g. default a Year filter to the current year. */
  defaultFilters?: ColumnFiltersState
  /** Called with the column filters on mount and whenever they change. */
  onFiltersChange?: (filters: ColumnFiltersState) => void
  /** Column ids that are never shown but can still be filtered on, e.g. a
   *  Status filter for a value displayed elsewhere in the row. */
  hiddenColumns?: string[]
  filtersExtras?: React.ReactNode
  summarySlot?: React.ReactNode
  tableId?: string
  enableSelection?: boolean
  onSelectionChange?: (selected: TData[]) => void
  onFilteredRowsChange?: (rows: TData[]) => void
}

export type DataTableProps<TData, TValue> = BaseProps<TData, TValue> &
  (WithDatePicker<TData> | WithoutDatePicker)
