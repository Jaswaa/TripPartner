import { Compass } from 'lucide-react'

export default function BrandMark({ size = 'md', showTag = false }) {
  const iconWrap = size === 'sm' ? 'h-8 w-8 rounded-lg' : 'h-9 w-9 rounded-xl'
  const iconSize = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'
  const wordmarkSize = size === 'sm' ? 'text-lg' : 'text-xl sm:text-[1.35rem]'

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        className={`flex shrink-0 items-center justify-center ${iconWrap} border border-[#FF9F43]/30
        bg-[#FF9F43]/15 text-[#FF9F43] shadow-sm shadow-[#FF9F43]/10`}
        aria-hidden="true"
      >
        <Compass className={iconSize} strokeWidth={2.2} />
      </span>
      <span className="flex flex-col leading-none">
        <span className={`font-display font-bold tracking-tight text-[#F1F5F9] ${wordmarkSize}`}>
          TripPartner<span className="text-[#FF9F43]">.</span>
        </span>
        {showTag && (
          <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#94A3B8]">
            Midnight Explorer
          </span>
        )}
      </span>
    </span>
  )
}
