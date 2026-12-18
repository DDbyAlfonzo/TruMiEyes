import { GetServerSideProps } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../api/auth/[...nextauth]";
import { coverPhoto, coverSelect } from "../../lib/cover";
import { formatDay } from "../../lib/dueDate";
import { isGalleryClosed } from "../../lib/workflowRules";
import { STUDIO_CONTACT_NAME } from "../../lib/studio";
import { prisma } from "../../lib/prisma";
import Head from "next/head";
import Link from "next/link";
import { getDisplayUrl, getThumbnailUrl } from "../../lib/storage";
import { GalleryHeader } from "../../components/gallery/GalleryHeader";

type Props = {
  projects: {
    id: string;
    title: string;
    status: string;
    createdAt: string;
    photoCount: number;
    coverImageUrl: string | null;
    coverFocus: string;
    /** "Friday 15 January" once the gallery has closed. */
    closed: string | null;
  }[];
};

export default function ClientDashboard({ projects }: Props) {
  return (
    <div className="gallery-theme min-h-screen">
      <Head>
        <title>Your galleries | TruMiEyes</title>
        <meta name="theme-color" content="#FAFAF8" />
      </Head>
      <GalleryHeader />
      <main className="mx-auto max-w-[1360px] px-4 pb-20 pt-10 md:px-10 md:pt-16">
        <p className="text-[11px] uppercase tracking-brand text-ink-soft">Welcome back</p>
        <h1 className="mt-3 font-display text-5xl font-extralight leading-none text-trumi-ink md:text-7xl">Your galleries</h1>

        {projects.length === 0 ? (
          <div className="mt-10 rounded-xl border border-dashed border-hairline px-6 py-20 text-center">
            <p className="font-display text-2xl font-light text-trumi-ink">Your photos are on their way</p>
            <p className="mt-2 text-sm text-ink-soft">Galleries appear here as soon as they're ready for you.</p>
          </div>
        ) : (
          <ul className="mt-10 grid gap-x-6 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
            {projects.map((project, index) => {
              const card = (
                <>
                  <div className="aspect-[4/3] overflow-hidden rounded-lg bg-stone">
                    <img
                      src={project.coverImageUrl || "/bg.jpg"}
                      alt=""
                      style={{ objectPosition: project.coverFocus }}
                      className={project.closed ? "h-full w-full object-cover opacity-50 grayscale" : "h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.03]"}
                    />
                  </div>
                  <div className="mt-4 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-semibold text-trumi-ink">{project.title}</h2>
                      <p className="mt-1 text-sm leading-6 text-ink-soft">
                        {project.closed
                          ? `Closed on ${project.closed}. Contact ${STUDIO_CONTACT_NAME} if you still need your photos.`
                          : `${project.photoCount} photos · ${new Date(project.createdAt).toLocaleDateString("en-ZA", { month: "long", year: "numeric", timeZone: "Africa/Johannesburg" })}`}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-hairline px-3 py-1 text-xs text-trumi-ink">{project.closed ? "Closed" : STATUS_COPY[project.status] || "Ready"}</span>
                  </div>
                </>
              );
              return (
                <li key={project.id} className="animate-tile-in" style={{ animationDelay: `${index * 60}ms` }}>
                  {project.closed ? (
                    card
                  ) : (
                    <Link
                      href={`/projects/${project.id}`}
                      className="group block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40 focus-visible:ring-offset-4 focus-visible:ring-offset-paper"
                    >
                      {card}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}

const STATUS_COPY: Record<string, string> = {
  SHARED: "Ready to choose",
  IN_REVIEW: "Changes requested",
  APPROVED: "Approved",
  COMPLETED: "Delivered",
};

export const getServerSideProps: GetServerSideProps = async (context) => {
  const session = await getServerSession(context.req, context.res, authOptions);
  if (!session || session.user?.role !== "CLIENT") {
    return { redirect: { destination: "/login", permanent: false } };
  }

  const projects = await prisma.clientProject.findMany({
    where: {
      clientId: session.user?.id as string,
      status: { not: "DRAFT" },
      // In with a gallery's link and code: only that gallery.
      ...(session.user.galleryId ? { id: session.user.galleryId } : {}),
    },
    select: {
      id: true,
      title: true,
      status: true,
      createdAt: true,
      closesAt: true,
      ...coverSelect,
      _count: {
        select: {
          images: { where: { status: { in: ["CLIENT_REVIEW", "APPROVED"] } } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return {
    props: {
      projects: await Promise.all(
        projects.map(async (project) => ({
          id: project.id,
          title: project.title,
          status: project.status,
          createdAt: project.createdAt.toISOString(),
          photoCount: project._count.images,
          coverImageUrl: coverPhoto(project) ? getThumbnailUrl(await getDisplayUrl(coverPhoto(project)?.imagePath ?? "", "/bg.jpg"), 1200) : null,
          coverFocus: `${project.coverFocusX}% ${project.coverFocusY}%`,
          closed: project.closesAt && isGalleryClosed(project.closesAt) ? formatDay(project.closesAt) : null,
        })),
      ),
    },
  };
};
