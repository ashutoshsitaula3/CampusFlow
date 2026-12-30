package campusflow.api;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.ResponseEntity;
import java.util.List;

@SpringBootApplication
@RestController
@RequestMapping("/api")
public class Application {
    public static void main(String[] args) {
        SpringApplication.run(Application.class, args);
    }

    private final Campus campus;
    private final JdbcTemplate db;

    public Application(Campus campus, JdbcTemplate db) {
        this.campus = campus;
        this.db = db;
    }

    @Bean
    ApplicationRunner refreshDestinations(TransactionTemplate transaction) {
        // Replace only this derived index. Readers see the old or new snapshot atomically.
        return args -> transaction.executeWithoutResult(status -> {
            db.execute("LOCK TABLE destination IN EXCLUSIVE MODE");
            db.update("DELETE FROM destination");
            for (var n : campus.destinations()) {
                db.update("INSERT INTO destination VALUES (?, ?, ST_SetSRID(ST_MakePoint(?, ?),4326)::geography)",
                    n.id(), n.name(), n.lon(), n.lat());
            }
        });
    }

    @GetMapping("/route")
    ResponseEntity<Campus.Route> route(@RequestParam String from, @RequestParam String to) {
        return ResponseEntity.of(campus.route(from, to));
    }

    record Nearby(String id, String name, double metres) {}

    @GetMapping("/nearby")
    ResponseEntity<List<Nearby>> nearby(@RequestParam double lat, @RequestParam double lon) {
        if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return ResponseEntity.badRequest().build();
        return ResponseEntity.ok(db.query("""
            WITH origin AS (SELECT ST_SetSRID(ST_MakePoint(?, ?),4326)::geography AS p)
            SELECT id, name, ST_Distance(position, p) AS metres
            FROM destination CROSS JOIN origin
            WHERE ST_DWithin(position, p, 400)
            ORDER BY metres, id LIMIT 5
            """, (rs, row) -> new Nearby(rs.getString(1), rs.getString(2), rs.getDouble(3)), lon, lat));
    }
}
