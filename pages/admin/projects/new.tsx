import { GetServerSideProps } from "next";
import { FormEvent, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/router";
import { getServerSession } from "next-auth";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { authOptions } from "../../api/auth/[...nextauth]";
import { useAppPaths } from "../../../lib/appPaths";
import { readApiJson } from "../../../lib/clientApi";
import { formatShootDate } from "../../../lib/shoots";
import { GalleryCover } from "../../../components/GalleryCover";
import { ShootFields } from "../../../components/studio/ShootFields";
import { StudioShell } from "../../../components/studio/StudioShell";
import { Field, StudioButton, fieldClass } from "../../../components/studio/ui";
import { cn } from "../../../lib/utils";

/** Stands in until the gallery has photos of its own. */
const SAMPLE_COVER = "/login/1.jpg";

/** A name, then a few details. Photos, cover, rules and the client come next, on the gallery's own page. */
export default function NewGalleryPage() {
  const router = useRouter();
  const { admin } = useAppPaths();
  const ids = useId();
  const [step, setStep] = useState<1 | 2>(1);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [shoot, setShoot] = useState({ shootDate: "", shootType: "", location: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  // Says the new step out loud, and starts the keyboard there.
  useEffect(() => {
    if (moved.current) heading.current?.focus();
    moved.current = true;
  }, [step]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (step === 1) {
      setStep(2);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const gallery = await readApiJson<{ id: string }>(
        await fetch("/api/admin/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, description, ...shoot }) }),
        "Couldn't create the gallery.",
      );
      await router.push(`${admin}/projects/${gallery.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't create the gallery.");
      setSaving(false);
    }
  };

  const meta = [shoot.shootType, shoot.shootDate && formatShootDate(`${shoot.shootDate}T12:00:00+02:00`), shoot.location].filter(Boolean).join(" · ");

  return (
    <StudioShell title="New gallery">
      <main className="mx-auto grid max-w-[1360px] gap-14 px-4 pb-20 pt-10 md:px-10 md:pt-16 lg:grid-cols-[minmax(0,480px)_minmax(0,1fr)] lg:gap-20">
        <form onSubmit={submit}>
          <p className="text-[15px] text-ink-soft">Step {step} of 2</p>
          <h1 ref={heading} tabIndex={-1} className="mt-3 font-display text-4xl font-extralight leading-tight text-trumi-ink outline-none md:text-6xl">
            {step === 1 ? "Name your gallery" : "About the shoot"}
          </h1>
          {step === 1 ? (
            <div className="mt-10">
              <Field
                label="Gallery name"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Thandi & Sipho"
                hint="Your client sees this on the cover. You can change it later."
                required
                pattern=".*\S.*"
                title="Give the gallery a name"
                maxLength={120}
                autoFocus
              />
            </div>
          ) : (
            <div className="mt-10 space-y-5">
              <p className="-mt-5 text-[15px] leading-7 text-ink-soft">All optional. It helps you find the gallery later.</p>
              <ShootFields value={shoot} onChange={setShoot} />
              <div>
                <label htmlFor={`${ids}-description`} className="mb-1.5 block text-sm font-semibold text-trumi-ink">
                  Message for your client
                </label>
                <textarea
                  id={`${ids}-description`}
                  rows={3}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Shown on the cover, under the name"
                  maxLength={400}
                  className={cn(fieldClass, "resize-none py-3 leading-6")}
                />
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-5 text-[15px] leading-6 text-trumi-red-deep">
              {error}
            </p>
          )}
          <div className="mt-8 flex gap-2">
            {step === 2 && (
              <StudioButton onClick={() => setStep(1)} disabled={saving}>
                <ArrowLeft size={16} /> Back
              </StudioButton>
            )}
            <StudioButton type="submit" look="primary" disabled={saving} className="flex-1 sm:flex-none">
              {step === 1 ? "Next" : saving ? "Creating…" : "Create gallery"} {!saving && <ArrowRight size={16} />}
            </StudioButton>
          </div>
        </form>

        <div className="hidden lg:block" aria-hidden="true">
          <div className="sticky top-28 aspect-[4/3] overflow-hidden rounded-2xl bg-trumi-ink [&_p]:!text-[13px] [&_p]:!leading-5 [&_p.text-2xl]:!text-5xl [&_p.text-2xl]:!leading-none">
            <GalleryCover preview look={{ style: "FULL", focusX: 50, focusY: 40 }} photoUrl={SAMPLE_COVER} title={title.trim() || "Gallery name"} meta={meta} message={description} />
          </div>
        </div>
      </main>
    </StudioShell>
  );
}

export const getServerSideProps: GetServerSideProps = async (context) => {
  const session = await getServerSession(context.req, context.res, authOptions);
  if (!session || session.user?.role !== "ADMIN") return { redirect: { destination: "/login", permanent: false } };
  return { props: {} };
};
