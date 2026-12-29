import Image from "next/image";
import { CheckCircle2 } from "lucide-react";

/** Hero photo collage (Pexels, see public/images/CREDITS.md). An admin hero banner, if set, replaces the main photo. */
export function HeroVisual({ imageUrl }: { imageUrl?: string | null }) {
  return (
    <div className="relative mx-auto grid h-[440px] w-full max-w-[540px] grid-cols-5 grid-rows-2 gap-3 sm:h-[520px]">
      <div className="relative col-span-3 row-span-2 overflow-hidden rounded-[32px] shadow-[0_30px_70px_-35px_rgba(18,61,117,.6)]">
        <Image src={imageUrl ?? "/images/hero-makeup.jpg"} alt="A makeup artist applying makeup to a client" fill priority sizes="(max-width: 1024px) 60vw, 330px" className="object-cover object-[62%_center]" />
      </div>
      <div className="relative col-span-2 overflow-hidden rounded-[28px]"><Image src="/images/hero-braids.jpg" alt="Braids being styled" fill priority sizes="(max-width: 1024px) 40vw, 210px" className="object-cover object-top" /></div>
      <div className="relative col-span-2 overflow-hidden rounded-[28px]"><Image src="/images/hero-barber.jpg" alt="A barber giving a haircut" fill sizes="(max-width: 1024px) 40vw, 210px" className="object-cover" /></div>
      <div className="glass absolute -left-3 bottom-8 rounded-3xl p-3.5 pr-5 sm:-left-8" aria-hidden>
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-2xl bg-ok-soft text-ok"><CheckCircle2 className="size-5" /></span>
          <div><p className="text-sm font-semibold text-ink">Booking confirmed</p><p className="text-xs text-muted">Sat, 10:00</p></div>
        </div>
      </div>
    </div>
  );
}
