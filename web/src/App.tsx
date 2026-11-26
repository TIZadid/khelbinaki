import { useEffect } from "react";
import { AppShell } from "@/components/AppShell";
import { matchEditPath, matchManagePath, matchPostPath, usePath } from "@/lib/router";
import { HomePage } from "@/pages/HomePage";
import { AlertsPage } from "@/pages/AlertsPage";
import { BoardPage } from "@/pages/BoardPage";
import { ChaPage } from "@/pages/ChaPage";
import { EditPostPage } from "@/pages/EditPostPage";
import { HelpPage } from "@/pages/HelpPage";
import { MePage } from "@/pages/MePage";
import { NewPostPage } from "@/pages/NewPostPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { PostPage } from "@/pages/PostPage";

/** Old addresses people may still have: the keeper profile and My posts now live in Me; manage links open the post. */
function redirectFor(path: string): string | null {
  if (path === "/keeper" || path === "/my-posts") return "/me";
  const manageId = matchManagePath(path);
  return manageId ? `/p/${manageId}` : null;
}

export default function App() {
  const path = usePath();
  const redirect = redirectFor(path);
  useEffect(() => {
    if (redirect) {
      window.history.replaceState(null, "", redirect);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
  }, [redirect]);

  const postId = matchPostPath(path);
  const editId = matchEditPath(path);

  let page;
  if (redirect) page = null;
  else if (path === "/") page = <HomePage />;
  else if (path === "/gk-lagbe") page = <BoardPage key="gk" type="gk_needed" />;
  else if (path === "/opponent-lagbe") page = <BoardPage key="opp" type="opponent_needed" />;
  else if (path === "/me") page = <MePage />;
  else if (path === "/help") page = <HelpPage />;
  else if (path === "/alerts") page = <AlertsPage />;
  else if (path === "/cha") page = <ChaPage />;
  else if (path === "/new" || path === "/new/keeper") page = <NewPostPage key="gk" type="gk_needed" />;
  else if (path === "/new/opponent") page = <NewPostPage key="opponent" type="opponent_needed" />;
  else if (editId) page = <EditPostPage key={editId} id={editId} />;
  else if (postId) page = <PostPage key={postId} id={postId} />;
  else page = <NotFoundPage />;

  return <AppShell>{page}</AppShell>;
}
