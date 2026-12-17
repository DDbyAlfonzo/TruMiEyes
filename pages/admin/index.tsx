import { GetServerSideProps } from "next";
import Link from "next/link";
import { useMemo, useState } from "react";
import { getServerSession } from "next-auth";
import { coverPhoto, coverSelect } from "../../lib/cover";
import { daysUntil, inDays } from "../../lib/dueDate";
import { timeAgo } from "../../lib/notifications";
import { ArrowRight, Plus, Search } from "lucide-react";
import { authOptions } from "../api/auth/[...nextauth]";
import { prisma } from "../../lib/prisma";
import { useAppPaths } from "../../lib/appPaths";
import { STATUS_NAMES } from "../../lib/projectStatus";
import { clientNameOf, formatShootDate } from "../../lib/shoots";
import { getDisplayUrl, getThumbnailUrl } from "../../lib/storage";
import { isGalleryClosed, type AppProjectStatus } from "../../lib/workflowRules";
import { StudioHeading, StudioShell } from "../../components/studio/StudioShell";
import { Empty, buttonClass, fieldClass } from "../../components/studio/ui";
import { cn } from "../../lib/utils";

export type StudioGallery = {
  id: string;
  title: string;
  clientName: string;
  /** "Wedding, 12 December 2026, Cape Town" */
  shoot: string;
  status: AppProjectStatus;
  createdAt: string;
  photoCount: number;
  coverUrl: string | null;
  /** Photos the client sent that the studio hasn't started on. */
  newRequests: number;
  /** The client sent their selection and it hasn't been approved. */
  selectionWaiting: boolean;
  /** "Opened 2 hours ago", or null while it's a draft. */
  opened: string | null;
  /** Days until the selection is due, while the client is still choosing. */
  dueIn: number | null;
  coverFocus: string;
  closed: boolean;
  /** "Photos go in 5 days" once the countdown is running. */
  removal: string | null;
  /** The client wants changes to the album. */
  albumWaiting: boolean;
};

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

export default function StudioHome({ galleries }: { galleries: StudioGallery[] }) {
  const { admin } = useAppPaths();
  const [query, setQuery] = useState("");

  const todo = galleries.flatMap((gallery) => [
    ...(gallery.newRequests > 0
      ? [{ key: `${gallery.id}-r`, href: `${admin}/projects/${gallery.id}?tab=requests`, who: gallery.clientName, what: `sent ${plural(gallery.newRequests, "photo")} to print or edit` }]
      : []),
    ...(gallery.selectionWaiting
      ? [{ key: `${gallery.id}-s`, href: `${admin}/projects/${gallery.id}?tab=picks`, who: gallery.clientName, what: "finished choosing their favourites" }]
      : []),
    ...(gallery.albumWaiting ? [{ key: `${gallery.id}-a`, href: `${admin}/projects/${gallery.id}?tab=album`, who: gallery.clientName, what: "asked for changes to their album" }] : []),
    ...(gallery.dueIn !== null && gallery.dueIn < 0
      ? [{ key: `${gallery.id}-d`, href: `${admin}/projects/${gallery.id}?tab=picks`, who: gallery.clientName, what: "hasn't sent their selection, and the date has passed" }]
      : []),
  ]);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term ? galleries.filter((gallery) => `${gallery.title} ${gallery.clientName} ${gallery.shoot}`.toLowerCase().includes(term)) : galleries;
  }, [galleries, query]);

  return (
    <StudioShell title="Galleries">
      <main className="mx-auto max-w-[1360px] px-4 pb-20 pt-10 md:px-10 md:pt-16">
        <StudioHeading title="Galleries">
          <Link href={`${admin}/projects/new`} className={buttonClass("primary")}>
            <Plus size={17} /> New gallery
          </Link>
        </StudioHeading>

        {todo.length > 0 && (
          <section aria-labelledby="todo" className="mt-10">
            <h2 id="todo" className="text-base font-semibold text-trumi-ink">
              Waiting for you
            </h2>
            <ul className="mt-3 divide-y divide-hairline border-y border-hairline">
              {todo.map((item) => (
                <li key={item.key}>
                  <Link
                    href={item.href}
                    className="group flex min-h-[60px] items-center justify-between gap-4 py-3 text-[15px] leading-6 text-trumi-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40"
                  >
                    <span className="min-w-0 break-words">
                      <span className="font-semibold">{item.who}</span> {item.what}
                    </span>
                    <ArrowRight size={18} className="shrink-0 transition group-hover:translate-x-1" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {galleries.length === 0 ? (
          <div className="mt-10">
            <Empty title="Create your first gallery" body="Add a client, upload their photos, then send them a private link and code.">
              <Link href={`${admin}/projects/new`} className={buttonClass("primary")}>
                New gallery
              </Link>
            </Empty>
          </div>
        ) : (
          <>
            {galleries.length > 5 && (
              <div className="relative mt-10 max-w-sm">
                <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-soft" />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  aria-label="Search galleries"
                  placeholder="Search by name, client or type"
                  className={cn(fieldClass, "h-12 pl-10")}
                />
              </div>
            )}
            {visible.length === 0 ? (
              <p className="mt-10 text-[15px] text-ink-soft">No gallery matches “{query.trim()}”.</p>
            ) : (
              <ul className="mt-10 grid gap-x-6 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
                {visible.map((gallery) => (
                  <li key={gallery.id}>
                    <Link
                      href={`${admin}/projects/${gallery.id}`}
                      className="group block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40 focus-visible:ring-offset-4 focus-visible:ring-offset-paper"
                    >
                      <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-stone">
                        {gallery.coverUrl ? (
                          <img src={gallery.coverUrl} alt="" loading="lazy" style={{ objectPosition: gallery.coverFocus }} className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.03]" />
                        ) : (
                          <span className="text-sm text-ink-soft">No photos yet</span>
                        )}
                      </div>
                      <div className="mt-4 flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <h3 className="truncate text-lg font-semibold text-trumi-ink">{gallery.title}</h3>
                          <p className="mt-1 truncate text-sm text-ink-soft">
                            {gallery.clientName}, {plural(gallery.photoCount, "photo")}
                          </p>
                          {gallery.shoot && <p className="mt-0.5 truncate text-sm text-ink-soft">{gallery.shoot}</p>}
                          {(gallery.opened || gallery.dueIn !== null || gallery.removal) && (
                            <p className="mt-0.5 truncate text-sm text-ink-soft">
                              {[gallery.removal, gallery.opened, gallery.dueIn === null ? null : gallery.dueIn < 0 ? "picks overdue" : `picks due ${inDays(gallery.dueIn)}`].filter(Boolean).join(", ")}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 rounded-full border border-hairline px-3 py-1 text-[13px] text-trumi-ink">{gallery.closed ? "Closed" : STATUS_NAMES[gallery.status]}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>
    </StudioShell>
  );
}

export const getServerSideProps: GetServerSideProps<{ galleries: StudioGallery[] }> = async (context) => {
  const session = await getServerSession(context.req, context.res, authOptions);
  if (!session || session.user?.role !== "ADMIN") return { redirect: { destination: "/login", permanent: false } };

  const projects = await prisma.clientProject.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      client: { select: { name: true, email: true } },
      images: { where: { imagePath: { not: "" } }, orderBy: { uploadedAt: "asc" }, take: 1, select: { id: true, imagePath: true } },
      coverImage: coverSelect.coverImage,
      album: { select: { status: true, answeredAt: true } },
      selections: { where: { approvalStatus: { not: "PENDING" } }, select: { approvalStatus: true } },
      activity: { where: { type: "OPENED" }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
      _count: { select: { images: true, uploads: { where: { status: "NEW" } } } },
    },
  });

  return {
    props: {
      galleries: await Promise.all(
        projects.map(async (project) => ({
          id: project.id,
          title: project.title,
          clientName: project.client ? clientNameOf(project.client) : "No client yet",
          shoot: [project.shootType, project.shootDate && formatShootDate(project.shootDate), project.location].filter(Boolean).join(", "),
          status: project.status,
          createdAt: project.createdAt.toISOString(),
          photoCount: project._count.images,
          coverUrl: coverPhoto(project) ? getThumbnailUrl(await getDisplayUrl(coverPhoto(project)?.imagePath ?? "", "/bg.jpg"), 1200) : null,
          coverFocus: `${project.coverFocusX}% ${project.coverFocusY}%`,
          closed: isGalleryClosed(project.closesAt),
          removal: project.photosRemovedAt ? "Photos removed" : project.removeAt ? (daysUntil(project.removeAt) < 0 ? "Photos go soon" : `Photos go ${inDays(daysUntil(project.removeAt) + 1)}`) : null,
          albumWaiting: project.album?.status === "CHANGES" && project.album.answeredAt !== null,
          newRequests: project._count.uploads,
          selectionWaiting: project.selections.some((selection) => selection.approvalStatus === "SUBMITTED") && project.status !== "IN_REVIEW",
          opened:
            project.status === "DRAFT" ? null : project.activity[0] ? `Opened ${timeAgo(project.activity[0].createdAt.toISOString()).replace(/^[JY]/, (letter) => letter.toLowerCase())}` : "Not opened yet",
          dueIn:
            project.dueAt && !isGalleryClosed(project.closesAt) && (project.status === "IN_REVIEW" || (project.status === "SHARED" && project.selections.length === 0)) ? daysUntil(project.dueAt) : null,
        })),
      ),
    },
  };
};
