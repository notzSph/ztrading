export interface DataPoint {
    idx: number;
    time: string;
    value: number;
}

export type DataPoints = DataPoint[]
  
export interface ChartPoint {
    x: number        
    value: number | null
  }
  
export type ChartPoints = ChartPoint[]



export interface StatTileProps {
    title: string;
    value: number | number[];
  }

export type StatTilesProps = StatTileProps[]

/**  Generic Layout Props
*  
*  Generic Layout With Left Sidebar & Right Content 
*  @param ContentComponent ---> Content Component
*  
*/
export interface GenericLayoutProps {
  ContentComponent: React.ComponentType;
}


/**  Filter Options
*  
*  Generic Layout With Left Sidebar & Right Content 
*  @param id ---> Content Component
*  @param label ---> Content Component
*  
*/
export type FilterOption = {
  id: string | number;
  label?: string;
};

export type FilterDefinition<T extends string> =
  | {
      key: T;
      type: "file";
      accept?: string;
      label: string;
    }
  | {
      key: T;
      type: "text";
      placeholder: string;
      label?: string;
    }
  | {
      key: T;
      type: "checkbox";
      label: string;
    }
  | {
      key: T;
      type: "select";
      placeholder: string;
      options: FilterOption[];
      parseValue?: (value: string) => any;
    };



export interface SidebarTileProps {
  label: string;
  href: string;
  Icon: React.ComponentType<{ size?: number, className?: string }>;
  active: boolean;
  onClick?: () => void;
}

export interface SidebarItemDefinition {
  label: string;
  href: string;
  Icon: React.ComponentType<{ size?: number }>;
}

export type Keys = "file" | "by" | "compact"; // whatever you still need

export interface Layout {
  isDesktop: boolean;
  isTablet: boolean;
  isMobile: boolean;
}