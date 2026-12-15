import { useRouter } from "next/router";
import StudioGalleryPage, { type StudioGalleryProps } from "../../../admin/projects/[id]";
import { DemoFrame } from "../../../../components/DemoFrame";
import { installDemoMocks } from "../../../../lib/demoMock";
import { clientOf, demoState } from "../../../../lib/demoStore";

installDemoMocks();

export default function DemoStudioGallery() {
  const router = useRouter();
  const tab = router.query.tab as StudioGalleryProps["initialTab"] | undefined;

  if (!router.isReady) return null;
  return (
    <DemoFrame>
      {() => {
        const project = demoState().projects.find((item) => item.id === router.query.id);
        if (!project) return <p className="gallery-theme min-h-screen p-10">This sample gallery doesn't exist.</p>;
        return (
          <StudioGalleryPage
            key={project.id}
            project={{ ...project, clientName: clientOf(project)?.name || clientOf(project)?.email || "Client", shareUrl: `${window.location.origin}/demo` }}
            photos={project.photos.map((photo) => ({ ...photo, imageUrl: photo.src, thumbUrl: photo.src, downloadUrl: photo.src }))}
            requests={project.uploads}
            selection={project.selection}
            initialTab={tab || "photos"}
          />
        );
      }}
    </DemoFrame>
  );
}
