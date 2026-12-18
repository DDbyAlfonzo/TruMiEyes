import { GetServerSideProps } from "next";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import { getServerSession } from "next-auth";
import { signIn } from "next-auth/react";
import { authOptions } from "../api/auth/[...nextauth]";
import { coverPhoto, coverSelect } from "../../lib/cover";
import { formatDay } from "../../lib/dueDate";
import { prisma } from "../../lib/prisma";
import { getDisplayUrl, getThumbnailUrl } from "../../lib/storage";
import {
  ACCESS_CODE_LENGTH,
  ACCESS_LOCK_MINUTES,
  MAX_ACCESS_ATTEMPTS,
  canOpenGalleryByLink,
  isValidShareSlug,
} from "../../lib/galleryAccessRules";
import { STUDIO_CONTACT_NAME } from "../../lib/studio";
import { AuthButton, AuthMessage, AuthShell } from "../../components/auth/AuthShell";
import { openForCode } from "../../lib/aperture";
import { CodeInput } from "../../components/gallery/CodeInput";
import { markClientHere } from "../../lib/clientPresence";
import { InstallPrompt } from "../../components/InstallPrompt";

type Props = {
  slug: string;
  projectId: string;
  title: string;
  photoCount: number;
  coverUrl: string | null;
  /** "Friday 15 January" once the gallery has closed. */
  closed: string | null;
};

export default function GalleryAccessPage({ slug, projectId, title, photoCount, coverUrl, closed }: Props) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [clicks, setClicks] = useState(0);
  const [accepted, setAccepted] = useState(false);
  const boxesRef = useRef<HTMLFieldSetElement>(null);

  // The boxes are off while a code is checked, so put the cursor back once they're on again.
  useEffect(() => {
    if (clicks > 0) boxesRef.current?.querySelector("input")?.focus();
  }, [clicks]);

  const open = async (value = code) => {
    if (value.length !== ACCESS_CODE_LENGTH || loading) return;
    setLoading(true);
    setError("");
    const result = await signIn("gallery", { slug, code: value, redirect: false });
    if (result?.ok && !result.error) {
      markClientHere(`/g/${slug}`);
      setAccepted(true);
      // Time for the last part to land and the flash to fire.
      await new Promise((resolve) => window.setTimeout(resolve, 700));
      await router.replace(`/projects/${projectId}`);
      return;
    }
    setLoading(false);
    setCode("");
    setClicks((value) => value + 1);
    setError(
      `That code didn't work. Check the message from ${STUDIO_CONTACT_NAME} and try again. After ${MAX_ACCESS_ATTEMPTS} tries, the link pauses for ${ACCESS_LOCK_MINUTES} minutes.`,
    );
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    open();
  };

  if (closed) {
    return (
      <AuthShell tab={title} noindex formHeight={240} title={title} intro={`This gallery closed on ${closed}. Contact ${STUDIO_CONTACT_NAME} if you still need your photos.`} camera={{ open: 0 }}>
        {null}
      </AuthShell>
    );
  }

  return (
    <AuthShell
      tab={title}
      noindex
      formHeight={390}
      title={title}
      intro={
        router.query.away === "1"
          ? `You left your gallery, so we locked it to keep your photos private. Enter your ${ACCESS_CODE_LENGTH}-digit code to carry on. Your picks are saved.`
          : `${photoCount === 1 ? "Your photo is" : `Your ${photoCount} photos are`} ready. Enter the ${ACCESS_CODE_LENGTH}-digit code ${STUDIO_CONTACT_NAME} sent with your link.`
      }
      // The camera starts in pieces. Every digit puts one back, and opens the lens further onto their own photo.
      camera={{
        photo: coverUrl ? { src: coverUrl } : undefined,
        parts: accepted ? ACCESS_CODE_LENGTH : code.length,
        open: openForCode(code.length, ACCESS_CODE_LENGTH),
        refusals: clicks,
        shots: accepted ? 1 : 0,
      }}
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <fieldset ref={boxesRef} disabled={loading}>
          <legend className="mb-1.5 text-[15px] font-semibold text-white">Gallery code</legend>
          <CodeInput
            length={ACCESS_CODE_LENGTH}
            value={code}
            onChange={(value) => {
              setCode(value);
              if (value && error) setError("");
            }}
            onComplete={open}
            invalid={Boolean(error)}
          />
        </fieldset>
        <AuthMessage error={error} />
        <AuthButton disabled={code.length !== ACCESS_CODE_LENGTH || loading}>{loading ? "Opening…" : "Open my gallery"}</AuthButton>
      </form>
      <div className="mt-5 empty:hidden">
        <InstallPrompt />
      </div>
    </AuthShell>
  );
}

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const slug = context.params?.slug;
  if (!isValidShareSlug(slug)) return { notFound: true };

  const project = await prisma.clientProject.findUnique({
    where: { shareSlug: slug },
    select: {
      id: true,
      title: true,
      status: true,
      clientId: true,
      accessCodeHash: true,
      closesAt: true,
      ...coverSelect,
      _count: { select: { images: { where: { status: { in: ["CLIENT_REVIEW", "APPROVED"] } } } } },
    },
  });
  if (!project || !project.accessCodeHash || project.status === "DRAFT") {
    return { notFound: true };
  }
  if (!canOpenGalleryByLink(project.status, project.closesAt)) {
    return { props: { slug, projectId: project.id, title: project.title, photoCount: 0, coverUrl: null, closed: project.closesAt ? formatDay(project.closesAt) : null } };
  }

  // Already signed in as this gallery's client? Skip the code.
  const session = await getServerSession(context.req, context.res, authOptions);
  if (session?.user?.role === "CLIENT" && session.user.id === project.clientId && (!session.user.galleryId || session.user.galleryId === project.id)) {
    return { redirect: { destination: `/projects/${project.id}`, permanent: false } };
  }

  const cover = coverPhoto(project);
  return {
    props: {
      slug,
      closed: null,
      projectId: project.id,
      title: project.title,
      photoCount: project._count.images,
      coverUrl: cover ? getThumbnailUrl(await getDisplayUrl(cover.imagePath, "/login/2.jpg"), 900) : null,
    },
  };
};
