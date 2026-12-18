import Head from "next/head";
import { STUDIO_CONTACT_NAME } from "../lib/studio";
import { Logo } from "../components/Logo";

export default function NotFoundPage() {
  return (
    <div className="gallery-theme flex min-h-screen flex-col items-start justify-center px-6 py-16 md:px-16">
      <Head>
        <title>Not here | TruMiEyes</title>
      </Head>
      <Logo className="w-[142px]" />
      <h1 className="mt-12 font-display text-5xl font-extralight leading-none text-trumi-ink md:text-7xl">There's nothing here</h1>
      <p className="mt-5 max-w-md text-[16px] leading-7 text-ink-soft">The link may have been turned off, or the gallery may have closed. Ask {STUDIO_CONTACT_NAME} for a new one.</p>
    </div>
  );
}
