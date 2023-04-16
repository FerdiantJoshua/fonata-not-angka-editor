import MainNavbar from "components/MainNavbar/MainNavbar";

export interface PageWithMainNavbarProps {
  children: JSX.Element;
}

function PageWithMainNavbar({ children }: PageWithMainNavbarProps) {
  return (
    <>
      <MainNavbar/>
      {children}
    </>
  );
}

export default PageWithMainNavbar;
