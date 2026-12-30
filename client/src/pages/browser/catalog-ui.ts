import natsort from "natsort"
import type { FullHit, Pack } from "../../entities"

export const adminPanel =
    "tw:min-w-0 tw:rounded-panel tw:border tw:border-solid tw:border-line tw:bg-surface tw:p-4 tw:sm:p-6"
export const adminLink =
    "tw:ui-focus tw:text-accent! tw:font-semibold tw:underline-offset-4"
export const adminTableRegion =
    "tw:ui-focus tw:min-w-0 tw:overflow-x-auto tw:rounded-panel tw:border tw:border-solid tw:border-line tw:bg-surface"
export const adminTable =
    "tw:w-full tw:border-collapse tw:text-left tw:text-sm tw:[&_td]:px-4 tw:[&_td]:py-2 tw:[&_th]:px-4 tw:[&_th]:py-3 tw:[&_thead]:bg-surface-raised tw:[&_thead]:text-muted tw:[&_tbody_tr]:border-0 tw:[&_tbody_tr]:border-t tw:[&_tbody_tr]:border-solid tw:[&_tbody_tr]:border-line"
export const emptyHit: FullHit = {
    title: "",
    artist: "",
    year: 0,
    belongs_to: "",
    playback_offset: 0,
    yt_id: "",
    packs: [],
}

const naturalSort = natsort()
export const byPackName = (a: Pack, b: Pack) => naturalSort(a.name, b.name)
