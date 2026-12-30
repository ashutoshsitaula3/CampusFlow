package campusflow.api;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class CampusTest {
    @Test
    void routesBetweenAllDestinations() throws Exception {
        var campus = new Campus(new ObjectMapper().disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES));
        var buildings = campus.destinations();
        assertEquals(18, buildings.size());
        for (var from : buildings) for (var to : buildings) {
            var trip = campus.route(from.id(), to.id()).orElseThrow();
            assertEquals(from.id(), trip.path().getFirst());
            assertEquals(to.id(), trip.path().getLast());
            assertEquals(from.equals(to), trip.metres() == 0);
        }
        assertEquals(343.61, campus.route("college-union-building", "pennsylvania-hall").orElseThrow().metres(), 0.001);
        assertTrue(campus.route("unknown", "hanson-hall").isEmpty());
    }
}
