import { Outlet, ScrollRestoration } from 'react-router-dom';

/** A new page starts at the top; going back returns to where the student was. */
export function Root() {
  return (
    <>
      <Outlet />
      <ScrollRestoration />
    </>
  );
}
