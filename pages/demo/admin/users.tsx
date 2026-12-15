import UsersPage from "../../admin/users";
import { DemoFrame } from "../../../components/DemoFrame";
import { installDemoMocks } from "../../../lib/demoMock";
import { demoState } from "../../../lib/demoStore";

installDemoMocks();

export default function DemoUsers() {
  return (
    <DemoFrame>
      {() => {
        const { users, projects } = demoState();
        return (
          <UsersPage
            currentUserId="studio"
            users={users.map((user) => ({ ...user, galleryCount: projects.filter((project) => project.clientId === user.id).length }))}
          />
        );
      }}
    </DemoFrame>
  );
}
