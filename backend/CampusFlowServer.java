import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.Executors;

/** Dependency-free Java 21 route service. Run from the repository root. */
public class CampusFlowServer {
    static final double SCALE = 0.65;
    record Node(String id, String name, String category, double x, double y) {}
    record Edge(String to, int metres, String kind, String key) {}
    record Entry(String id, int cost, double priority) {}
    record Route(boolean found, List<String> path, int distance, int minutes, int visited, String algorithm) {
        String json() {
            // Node IDs are validated when the dataset is loaded.
            return "{\"found\":"+found+",\"path\":["+String.join(",",path.stream().map(CampusFlowServer::quote).toList())+
                "],\"distance\":"+distance+",\"minutes\":"+minutes+",\"visited\":"+visited+",\"algorithm\":"+quote(algorithm)+"}";
        }
    }
    record Graph(Map<String,Node> nodes, Map<String,List<Edge>> adjacency) {
        static Graph load(Path path) throws IOException {
            Map<String,Node> nodes = new LinkedHashMap<>();
            Map<String,List<Edge>> adjacency = new LinkedHashMap<>();
            List<String[]> edges = new ArrayList<>();
            for(String line: Files.readAllLines(path)) {
                line=line.trim(); if(line.isEmpty()||line.startsWith("#")) continue;
                String[] r=line.split(",",-1);
                if(r[0].equals("node")&&r.length==6) {
                    if(!r[1].matches("[a-z0-9_-]+")||nodes.containsKey(r[1])) throw new IllegalArgumentException("Invalid node");
                    double x=Double.parseDouble(r[4]), y=Double.parseDouble(r[5]);
                    if(!Double.isFinite(x)||!Double.isFinite(y)) throw new IllegalArgumentException("Invalid coordinates");
                    nodes.put(r[1],new Node(r[1],r[2],r[3],x,y));adjacency.put(r[1],new ArrayList<>());
                } else if(r[0].equals("edge")&&r.length==5) edges.add(r);
                else throw new IllegalArgumentException("Invalid dataset row");
            }
            Set<String> keys=new HashSet<>();
            for(String[] r:edges) {
                Node a=nodes.get(r[1]),b=nodes.get(r[2]);
                double multiplier=Double.parseDouble(r[3]); String key=key(r[1],r[2]);
                if(a==null||b==null||a.equals(b)||!Double.isFinite(multiplier)||multiplier<1||!keys.add(key)||!Set.of("walk","stairs").contains(r[4])) throw new IllegalArgumentException("Invalid edge "+key);
                int metres=(int)Math.ceil(distance(a,b)*multiplier);
                adjacency.get(a.id()).add(new Edge(b.id(),metres,r[4],key));
                adjacency.get(b.id()).add(new Edge(a.id(),metres,r[4],key));
            }
            if(nodes.isEmpty())throw new IllegalArgumentException("Empty dataset");
            adjacency.replaceAll((id,list)->List.copyOf(list));
            return new Graph(Map.copyOf(nodes),Map.copyOf(adjacency));
        }
        Route route(String start,String end,String algorithm,boolean avoidStairs,Set<String> closed,int speed) {
            if(!nodes.containsKey(start)||!nodes.containsKey(end))throw new IllegalArgumentException("Unknown location");
            if(!Set.of("astar","dijkstra").contains(algorithm))throw new IllegalArgumentException("Unknown algorithm");
            if(speed<30||speed>150)throw new IllegalArgumentException("Speed must be between 30 and 150 m/min");
            Node goal=nodes.get(end);
            Map<String,Integer> costs=new HashMap<>();
            Map<String,String> prev=new HashMap<>();
            Set<String> visited=new HashSet<>();
            PriorityQueue<Entry> queue=new PriorityQueue<>(Comparator.comparingDouble(Entry::priority).thenComparing(Entry::id));
            costs.put(start,0);queue.add(new Entry(start,0,heuristic(start,goal,algorithm)));
            while(!queue.isEmpty()) {
                Entry current=queue.remove();String id=current.id();
                if(current.cost()!=costs.get(id)||!visited.add(id))continue;
                if(id.equals(end))break;
                for(Edge e:adjacency.get(id)) {
                    if(closed.contains(e.key())||(avoidStairs&&e.kind().equals("stairs")))continue;
                    int next=current.cost()+e.metres();
                    if(next<costs.getOrDefault(e.to(),Integer.MAX_VALUE)) {
                        costs.put(e.to(),next);prev.put(e.to(),id);
                        queue.add(new Entry(e.to(),next,next+heuristic(e.to(),goal,algorithm)));
                    }
                }
            }
            if(!visited.contains(end))return new Route(false,List.of(),0,0,visited.size(),algorithm);
            LinkedList<String> path=new LinkedList<>();
            for(String n=end;n!=null;n=prev.get(n))path.addFirst(n);
            int metres=costs.get(end);
            return new Route(true,List.copyOf(path),metres,(int)Math.ceil((double)metres/speed),visited.size(),algorithm);
        }
        private double heuristic(String id,Node goal,String algorithm) {
            return algorithm.equals("astar")?distance(nodes.get(id),goal):0;
        }
    }
    static double distance(Node a,Node b){return Math.hypot(a.x()-b.x(),a.y()-b.y())*SCALE;}
    static String key(String a,String b){return a.compareTo(b)<0?a+":"+b:b+":"+a;}
    static String quote(String s){return "\""+s.replace("\\","\\\\").replace("\"","\\\"").replace("\n","\\n").replace("\r","\\r")+"\"";}
    static Map<String,String> query(URI uri) {
        Map<String,String> result=new HashMap<>();
        if(uri.getRawQuery()==null)return result;
        for(String pair:uri.getRawQuery().split("&")){
            String[] parts=pair.split("=",2);
            result.put(URLDecoder.decode(parts[0],StandardCharsets.UTF_8),URLDecoder.decode(parts.length==2?parts[1]:"",StandardCharsets.UTF_8));
        }return result;
    }
    static void send(HttpExchange ex,int status,String type,byte[] bytes) throws IOException {
        ex.getResponseHeaders().set("Content-Type",type);
        ex.getResponseHeaders().set("X-Content-Type-Options","nosniff");
        ex.getResponseHeaders().set("Cache-Control","no-store");
        ex.sendResponseHeaders(status,bytes.length);
        try(OutputStream out=ex.getResponseBody()){out.write(bytes);}
    }
    static void json(HttpExchange ex,int status,String value)throws IOException {send(ex,status,"application/json; charset=utf-8",value.getBytes(StandardCharsets.UTF_8));}
    static void api(HttpExchange ex,Graph graph)throws IOException {
        if(!ex.getRequestMethod().equals("GET")){json(ex,405,"{\"error\":\"Method not allowed\"}");return;}
        String path=ex.getRequestURI().getPath();
        if(path.equals("/api/health")){json(ex,200,"{\"service\":\"CampusFlow\",\"nodes\":"+graph.nodes().size()+"}");return;}
        if(!Set.of("/api/route","/api/compare").contains(path)){json(ex,404,"{\"error\":\"Not found\"}");return;}
        try{
            Map<String,String> p=query(ex.getRequestURI());String start=p.getOrDefault("start",""),end=p.getOrDefault("end","");
            int speed=Integer.parseInt(p.getOrDefault("speed","80"));boolean avoid=Boolean.parseBoolean(p.getOrDefault("avoidStairs","false"));
            Set<String> closed=new HashSet<>(Arrays.asList(p.getOrDefault("closed","").split(",")));
            if(path.equals("/api/compare"))json(ex,200,"["+graph.route(start,end,"dijkstra",avoid,closed,speed).json()+","+graph.route(start,end,"astar",avoid,closed,speed).json()+"]");
            else json(ex,200,graph.route(start,end,p.getOrDefault("algorithm","astar"),avoid,closed,speed).json());
        }catch(IllegalArgumentException e){json(ex,400,"{\"error\":\"Invalid route parameters\"}");}
    }
    static void staticFile(HttpExchange ex,Path root)throws IOException {
        if(!ex.getRequestMethod().equals("GET")){json(ex,405,"{\"error\":\"Method not allowed\"}");return;}
        String requested=ex.getRequestURI().getPath();
        if(requested.equals("/"))requested="/index.html";
        Path file=root.resolve(requested.substring(1)).normalize();
        if(!file.startsWith(root)||!Files.isRegularFile(file)||!file.toRealPath().startsWith(root)){json(ex,404,"{\"error\":\"Not found\"}");return;}
        String name=file.getFileName().toString();String type=name.endsWith(".html")?"text/html":name.endsWith(".css")?"text/css":name.endsWith(".js")?"text/javascript":name.endsWith(".csv")?"text/csv":"application/octet-stream";
        send(ex,200,type+"; charset=utf-8",Files.readAllBytes(file));
    }
    static void check(boolean passed,String label){if(!passed)throw new AssertionError(label);}
    static void test(Graph graph) {
        int pairs=0;
        for(String start:graph.nodes().keySet())for(String end:graph.nodes().keySet())for(boolean stairs:new boolean[]{false,true}) {
            Route d=graph.route(start,end,"dijkstra",stairs,Set.of(),80),a=graph.route(start,end,"astar",stairs,Set.of(),80);
            check(d.found()==a.found()&&d.distance()==a.distance(),"A* and Dijkstra disagree");
            if(a.found()) {check(a.path().get(0).equals(start)&&a.path().get(a.path().size()-1).equals(end),"Wrong endpoints");int distance=0;
                for(int i=1;i<a.path().size();i++){String from=a.path().get(i-1),to=a.path().get(i);Edge edge=graph.adjacency().get(from).stream().filter(e->e.to().equals(to)).findFirst().orElseThrow();check(!stairs||!edge.kind().equals("stairs"),"Stairs used");distance+=edge.metres();}
                check(distance==a.distance(),"Incorrect path cost");
            }pairs++;
        }
        Route direct=graph.route("library","penn","astar",false,Set.of(),80), detour=graph.route("library","penn","astar",true,Set.of(),80);
        check(detour.distance()>direct.distance(),"Constraint should create detour");
        Route blocked=graph.route("library","penn","astar",false,Set.of(key("library","penn")),80);
        check(blocked.distance()>direct.distance(),"Closure should create a detour");
        Route same=graph.route("hanson","hanson","astar",false,Set.of(),80);
        check(same.found()&&same.distance()==0&&same.path().size()==1,"Same location");
        Graph isolated=new Graph(Map.of("a",new Node("a","A","academic",0,0),"b",new Node("b","B","academic",1,1)),Map.of("a",List.of(),"b",List.of()));
        check(!isolated.route("a","b","astar",false,Set.of(),80).found(),"Unreachable should return no route");
        try{graph.route("unknown","penn","astar",false,Set.of(),80);throw new AssertionError("Invalid location accepted");}catch(IllegalArgumentException acceptable){}
        System.out.println("PASS: "+pairs+" algorithm agreement cases plus route constraint and validation checks.");
    }
    public static void main(String[] args)throws IOException {
        Path root=Path.of("docs").toRealPath(); Graph graph=Graph.load(root.resolve("data/campus.csv"));
        if(args.length>0&&args[0].equals("--test")){test(graph);return;}
        int port=args.length>0?Integer.parseInt(args[0]):8080;
        HttpServer server=HttpServer.create(new InetSocketAddress(System.getenv().getOrDefault("CAMPUSFLOW_BIND","127.0.0.1"),port),0);
        server.createContext("/api/",ex->api(ex,graph));server.createContext("/",ex->staticFile(ex,root));
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());server.start();
        System.out.println("CampusFlow: http://127.0.0.1:"+port);
    }
}
