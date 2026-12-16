import type { GetServerSideProps } from "next";

/** Galleries live on the studio home page. Kept so old links and bookmarks still work. */
export default function ProjectsRedirect() {
  return null;
}

export const getServerSideProps: GetServerSideProps = async () => ({ redirect: { destination: "/admin", permanent: false } });
