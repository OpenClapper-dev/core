// The start-up clapper's timings (#523), one source for the Studio (BootClapper.tsx; feedback.css carries the same
// numbers for its animations) and the phone (apps/mobile/src/ui/bootClapper.tsx), so both move alike. No framework
// here: the phone imports it as `@openclapper/design/boot`.

/** How long the clap takes before the app may appear. */
export const BOOT_CLAP_MS = 700;
/** A new take this often while loading. */
export const BOOT_TAKE_MS = 1400;
/** One stripe step along the sticks. */
export const BOOT_STRIPE_MS = 5000;
/** The arm's rock, one way (it goes back and forth). */
export const BOOT_ROCK_MS = 2400;
/** The arm coming down. */
export const BOOT_SNAP_MS = 280;
