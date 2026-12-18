import Head from "next/head";
import type { GetStaticProps } from "next";
import type { ReactNode } from "react";
import { areOriginalsOn } from "../lib/originals";
import { Logo } from "../components/Logo";

/** Set NEXT_PUBLIC_STUDIO_EMAIL so clients have somewhere to send privacy requests. */
const CONTACT_EMAIL = process.env.NEXT_PUBLIC_STUDIO_EMAIL || "";
const UPDATED = "17 December 2026";

const LINK = "underline underline-offset-4 hover:text-trumi-red";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold text-trumi-ink">{title}</h2>
      <div className="mt-2 space-y-3 text-[16px] leading-7 text-ink-soft">{children}</div>
    </section>
  );
}

export default function PrivacyPage({ originals }: { originals: boolean }) {
  return (
    <div className="gallery-theme min-h-screen">
      <Head>
        <title>Privacy | TruMiEyes</title>
        <meta name="theme-color" content="#FAFAF8" />
      </Head>
      <main className="mx-auto max-w-2xl px-5 pb-24 pt-10 md:pt-16">
        <Logo className="w-[129px]" />
        <h1 className="mt-12 font-display text-5xl font-extralight leading-none text-trumi-ink md:text-6xl">Privacy</h1>
        <p className="mt-5 text-[16px] leading-7 text-ink-soft">
          Tru Mi Eyes (Pty) Ltd runs this site so you can view and choose your photos. This page explains what we keep about you, why, and what you can ask us to do with it.
        </p>
        <p className="mt-2 text-sm text-ink-soft">Last updated {UPDATED}</p>

        <Section title="What we keep">
          <ul className="list-disc space-y-2 pl-5">
            <li>Your name and email address.</li>
            <li>The date, type and place of your shoot, if TruMiEyes Studio adds them.</li>
            <li>The photos in your gallery, and any photos you send us to edit.</li>
            <li>Your favourites, labels, collections, comments and instructions.</li>
            <li>When you open your gallery, save photos or share its link, so TruMiEyes Studio knows your photos arrived.</li>
            <li>If you have a password, a scrambled version of it. We can't read it.</li>
          </ul>
        </Section>

        <Section title="Why we keep it">
          <p>To show you your photos, finish the work you asked for, and tell you when something changes. We don't sell your details or use your photos to advertise to you.</p>
        </Section>

        <Section title="Who can see it">
          <p>You, our studio team, and anyone you give your gallery link and code to. Galleries are private and can't be searched for.</p>
          <p>If you share a collection, anyone with that link can see the photos in it, without a code. You can stop sharing it at any time.</p>
          <p>A direct link to a single photo works for anyone who has it, so only share those with people you trust.</p>
          <p>Companies that run the site for us also store or handle your information: Vercel (website), Neon (database){originals ? ", Cloudinary (gallery photos) and Cloudflare (full-size photos)" : " and Cloudinary (photos)"}. Their servers may be outside South Africa.</p>
        </Section>

        <Section title="On your device">
          <p>We use one cookie to keep you signed in. Photos you've viewed are saved on your device so they open faster, and they're cleared when you sign out. We don't use advertising or tracking cookies.</p>
        </Section>

        <Section title="How long we keep it">
          <p>Once your finished photos are delivered and you've saved them all, we keep them for another 7 days, then delete them from this site. We'll tell you the date and remind you before it. TruMiEyes Studio can also choose a different date. This includes any photos you sent us.</p>
          <p>Your name, choices, comments and instructions stay as a record of the job until your gallery is deleted. If your gallery has a closing date, you can't open it after that day.</p>
          <p>You can ask us to delete it at any time, though we may need to keep some records, such as invoices, where the law says so.</p>
        </Section>

        <Section title="What you can ask for">
          <p>Under South Africa's Protection of Personal Information Act (POPIA), you can ask to see what we hold about you, correct it, delete it, or stop us using it.</p>
          <p>
            {CONTACT_EMAIL ? (
              <>
                Email us at{" "}
                <a href={`mailto:${CONTACT_EMAIL}`} className={LINK}>
                  {CONTACT_EMAIL}
                </a>
                .
              </>
            ) : (
              "Reply to the message your gallery link came in, and we'll help."
            )}
          </p>
          <p>
            If you're not happy with how we handle it, you can complain to the{" "}
            <a href="https://inforegulator.org.za/complaints/" target="_blank" rel="noreferrer" className={LINK}>
              Information Regulator
            </a>{" "}
            at{" "}
            <a href="mailto:POPIAComplaints@inforegulator.org.za" className={`${LINK} break-words`}>
              POPIAComplaints@inforegulator.org.za
            </a>
            .
          </p>
        </Section>
      </main>
    </div>
  );
}

/** Read when the site is built. Adding the storage keys needs a new deployment anyway. */
export const getStaticProps: GetStaticProps<{ originals: boolean }> = () => ({ props: { originals: areOriginalsOn() } });
