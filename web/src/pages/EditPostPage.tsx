import { Breadcrumbs } from "@/components/nav/Breadcrumbs";
import { useAsync } from "@/hooks/useAsync";
import { fetchPost } from "@/lib/api";
import { usePostSection } from "@/lib/nav";
import { NewPostPage } from "./NewPostPage";

/** /p/:id/edit — the post form, filled in. The API checks it's really the host. */
export function EditPostPage({ id }: { id: string }) {
  const { state } = useAsync((signal) => fetchPost(id, signal), [id]);
  usePostSection(state.status === "ready" && state.data ? state.data.listing_type : null);

  if (state.status === "ready" && state.data) {
    return <NewPostPage key={id} type={state.data.listing_type} editing={state.data} />;
  }
  return (
    <div className="mx-auto w-full max-w-2xl px-5 pt-8 pb-24 md:px-10">
      <Breadcrumbs items={[{ label: "Edit post" }]} />
      {state.status === "loading" ? (
        <div aria-busy="true" aria-label="Loading your post" className="mt-8 h-40 rounded-[20px] bg-muted motion-safe:animate-pulse" />
      ) : (
        <p role="alert" className="mt-8 text-muted-foreground">
          {state.status === "error" ? "Couldn't load this post. Check your connection." : "This post doesn't exist any more."}
        </p>
      )}
    </div>
  );
}
