import { GetServerSideProps } from "next";
import Head from "next/head";
import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { DownloadSheet } from "../../components/gallery/DownloadSheet";
import { PhotoColumns } from "../../components/PhotoColumns";
import { PhotoViewer, type ViewerPhoto } from "../../components/PhotoViewer";
import { StudioButton } from "../../components/studio/ui";
import { readApiJson } from "../../lib/clientApi";
import { isValidShareSlug } from "../../lib/galleryAccessRules";
import { prisma } from "../../lib/prisma";
import { getDisplayUrl, getThumbnailUrl } from "../../lib/storage";
import type { ZipFile } from "../../lib/zip";
import { isGalleryClosed } from "../../lib/workflowRules";
import { Logo } from "../../components/Logo";

type Props = { slug: string; title: string; gallery: string; photos: ViewerPhoto[] };

/** Just the photos in one shared collection. No sign-in, and no way through to the rest of the gallery. */
export default function SharedCollectionPage({ slug, title, gallery, photos }: Props) {
  const [index, setIndex] = useState<number | null>(null);
  const [zipping, setZipping] = useState(false);
  const [files, setFiles] = useState<ZipFile[] | null>(null);
  const canSave = photos.some((photo) => photo.downloadUrl);

  const downloadAll = async () => {
    setZipping(true);
    try {
      const answer = await readApiJson<{ url: string } | { files: ZipFile[] }>(
        await fetch("/api/downloads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug }) }),
        "Couldn't prepare your download.",
      );
      if ("files" in answer) {
        setFiles(answer.files);
        return;
      }
      toast.success("The photos are being zipped. The download starts in a moment.");
      window.location.assign(answer.url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't prepare your download.");
    } finally {
      setZipping(false);
    }
  };

  return (
    <div className="gallery-theme min-h-screen">
      <Head>
        <title>{`${title} | TruMiEyes`}</title>
        <meta name="robots" content="noindex, nofollow" />
        <meta name="theme-color" content="#FAFAF8" />
      </Head>
      <header className="mx-auto max-w-[1360px] px-4 pb-8 pt-8 md:px-10 md:pb-12 md:pt-12">
        <Logo className="w-[116px] md:w-[142px]" />
        <div className="mt-10 flex flex-wrap items-end justify-between gap-6 md:mt-16">
          <div className="min-w-0">
            <h1 className="break-words font-display text-5xl font-extralight leading-none text-trumi-ink md:text-7xl">{title}</h1>
            <p className="mt-4 text-[15px] text-ink-soft">
              {photos.length} {photos.length === 1 ? "photo" : "photos"} from {gallery}
            </p>
          </div>
          {canSave && (
            <StudioButton look="primary" onClick={downloadAll} disabled={zipping}>
              <Download size={16} /> {zipping ? "Preparing…" : "Download all"}
            </StudioButton>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-[1360px] px-2 pb-20 md:px-10">
        <PhotoColumns
          items={photos}
          render={(photo, position) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => setIndex(position)}
              aria-label={`Open ${photo.filename}`}
              className="mb-2 block w-full overflow-hidden rounded-md bg-stone focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red focus-visible:ring-offset-2 focus-visible:ring-offset-paper md:mb-3"
            >
              <img src={photo.thumbUrl} alt={photo.filename} loading={position < 6 ? "eager" : "lazy"} className="block min-h-[80px] w-full" />
            </button>
          )}
        />
      </main>
      {files && <DownloadSheet title={title} files={files} onClose={() => setFiles(null)} />}
      {index !== null && <PhotoViewer photos={photos} index={index} onIndexChange={setIndex} onClose={() => setIndex(null)} />}
    </div>
  );
}

export const getServerSideProps: GetServerSideProps<Props> = async ({ params, res }) => {
  const slug = params?.slug;
  if (!isValidShareSlug(slug)) return { notFound: true };
  const collection = await prisma.photoCollection.findUnique({
    where: { shareSlug: slug },
    select: {
      title: true,
      user: { select: { active: true } },
      project: { select: { title: true, status: true, closesAt: true } },
      photos: { where: { photo: { status: { in: ["CLIENT_REVIEW", "APPROVED"] } } }, orderBy: { addedAt: "asc" }, select: { photo: { select: { id: true, imagePath: true, filename: true, downloadable: true } } } },
    },
  });
  if (!collection || !collection.user.active || collection.project.status === "DRAFT" || isGalleryClosed(collection.project.closesAt) || collection.photos.length === 0) return { notFound: true };
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  return {
    props: {
      slug,
      title: collection.title,
      gallery: collection.project.title,
      photos: await Promise.all(
        collection.photos.map(async ({ photo }) => {
          const imageUrl = await getDisplayUrl(photo.imagePath, "/bg.jpg");
          return { id: photo.id, imageUrl, thumbUrl: getThumbnailUrl(imageUrl), filename: photo.filename, downloadUrl: photo.downloadable ? `/api/photos/download?id=${photo.id}&slug=${slug}` : "" };
        }),
      ),
    },
  };
};
