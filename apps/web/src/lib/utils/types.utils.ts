/**  Layout
*  
*  Layout State Manager
*  @param isLargeLayout ---> Desktop Layout Flag
*  @param isTablet  ---> Tablet Layout Flag
*  @param isMobile  ---> Mobile Layout Flag
*  
*/
export interface Layout {
  isLargeLayout: boolean;
  isTablet: boolean;
  isMobile: boolean;
}

/**  Generic Layout Props
*  
*  Generic Layout With Left Sidebar & Right Content 
*  @param ContentComponent ---> Content Component
*  
*/
export interface GenericLayoutProps {
  user: any; //TODO replace with proper user type
  ContentComponent: React.ComponentType;
}