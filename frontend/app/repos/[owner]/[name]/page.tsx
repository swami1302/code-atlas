import { Suspense } from "react";
import { Chat } from "@/components/chat";
import { RequireSignIn } from "@/components/sign-in";

// The URL says which repo. It is only known when someone visits, so reading it must
// sit inside Suspense (Cache Components): the rest of the page can be prebuilt.
export default function Page({
  params,
}: {
  params: Promise<{ owner: string; name: string }>;
}) {
  return (
    <Suspense>
      <RequireSignIn className="m-auto">
        {params.then(({ owner, name }) => (
          // key: another repo gets a fresh chat instead of this one's messages
          <Chat key={`${owner}/${name}`} owner={owner} name={name} />
        ))}
      </RequireSignIn>
    </Suspense>
  );
}
