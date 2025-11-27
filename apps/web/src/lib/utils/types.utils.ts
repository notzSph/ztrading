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
*  Generic Filter Options 
*  @param id ---> Content Component
*  @param label ---> Content Component
*  
*/
export type FilterOption = {
  id: string | number;
  label?: string;
};

/**  Filter Definition
*  
*  Generic Filter Options 
*  @param key ---> Key
*  @param type ---> Filter Type
*  @param accept ---> Accept File Types
*  @param label ---> Label
*  @param options ---> Filter Options
*  @param parseValue ---> Parse Value Function
*  
*/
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
      parseValue?: (value: string) => unknown;
    };

/**  Sidebar Tile Props
*  
*  Sidebar Tile Props Definition 
*  @param label ---> Sidebar Tile Label
*  @param href ---> Sidebar Tile Link
*  @param Icon ---> Sidebar Tile Icon woth size and className props
*  @param active ---> Sidebar Tile State
*  @param onClick ---> Sidebar Tile onClick Handler
*  
*/
export interface SidebarTileProps {
  Icon: React.ComponentType<{ size?: number, className?: string }>;
  label: string;
  href: string;
  active?: boolean;
  onClick?: () => void;
}

export type Keys = "file" | "by" | "compact" | "userId";

export interface Layout {
  isDesktop: boolean;
  isTablet: boolean;
  isMobile: boolean;
}
