import Image from "next/image";

// The client's logo (DEC-86), next to the name wherever the name leads home. The file
// is a rounded square on a pale ground, so the corners are rounded here as well and the
// ground does not show. Decorative: the name beside it is what is read out.
export function BrandLogo({
  size = 32,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <Image
      src="/logo.png"
      alt=""
      width={size}
      height={size}
      className={`shrink-0 rounded-[22%] ${className ?? ""}`}
    />
  );
}
