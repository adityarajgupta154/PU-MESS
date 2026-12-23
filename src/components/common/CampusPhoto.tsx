/** Hazy campus photo behind the welcome and sign-in pages. Phones get a small cropped file. */
export function CampusPhoto({ className }: { className: string }) {
  return (
    <picture>
      <source media="(max-width: 639px)" srcSet="/images/home/campus-bg-mobile.webp" />
      <img
        src="/images/home/campus-bg.webp"
        alt=""
        width={1600}
        height={814}
        className={className}
        // React 18 does not know the camelCase name of this attribute yet.
        {...{ fetchpriority: 'high' }}
      />
    </picture>
  );
}
