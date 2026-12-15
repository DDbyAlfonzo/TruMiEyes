import ClientGalleryPage from "../projects/[id]";
import { DemoFrame } from "../../components/DemoFrame";
import { installDemoMocks } from "../../lib/demoMock";
import { demoState } from "../../lib/demoStore";

installDemoMocks();

/** DEMO ONLY: the client gallery with sample photos. */
export default function DemoGallery() {
  return (
    <DemoFrame>
      {() => {
        const project = demoState().projects.find((item) => item.id === "demo")!;
        const photos = project.photos.filter((photo) => photo.status !== "HIDDEN");
        return (
          <ClientGalleryPage
            project={{ ...project, shareUrl: `${window.location.origin}/demo` }}
            coverUrl={photos[0]?.src ?? null}
            layouts={[]}
            photos={photos.map((photo) => ({ ...photo, imageUrl: photo.src, thumbUrl: photo.src, downloadUrl: photo.src }))}
            favouriteIds={photos.filter((photo) => photo.favourite).map((photo) => photo.id)}
            selection={project.selection && { selectedLayoutId: null, notes: project.selection.notes, approvalStatus: project.selection.approvalStatus }}
            uploads={project.uploads}
          />
        );
      }}
    </DemoFrame>
  );
}
