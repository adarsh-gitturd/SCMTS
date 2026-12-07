package handlers

import (
	"strings"
	"testing"

	"github.com/go-sql-driver/mysql"
)

func TestParseBusBody(t *testing.T) {
	tests := []struct {
		name      string
		body      string
		wantPlate string
		wantRoute *int64
		wantDrv   *int64
		wantErr   string
	}{
		{
			name:      "valid minimal",
			body:      `{"plate":" KL-07-CB-1101 "}`,
			wantPlate: "KL-07-CB-1101",
		},
		{
			name:      "valid with route and driver",
			body:      `{"plate":"TN01AB1234","route_id":2,"driver_id":9}`,
			wantPlate: "TN01AB1234",
			wantRoute: int64Ptr(2),
			wantDrv:   int64Ptr(9),
		},
		{
			name:      "explicit nulls allowed",
			body:      `{"plate":"BUS-1","route_id":null,"driver_id":null}`,
			wantPlate: "BUS-1",
		},
		{
			name:    "invalid json",
			body:    `{`,
			wantErr: "invalid JSON body",
		},
		{
			name:    "missing plate",
			body:    `{"route_id":1}`,
			wantErr: "plate is required",
		},
		{
			name:    "empty plate",
			body:    `{"plate":"   "}`,
			wantErr: "plate must be 1 to 20 characters",
		},
		{
			name:    "plate too long",
			body:    `{"plate":"123456789012345678901"}`,
			wantErr: "plate must be 1 to 20 characters",
		},
		{
			name:    "control char in plate",
			body:    `{"plate":"KL-07\n1101"}`,
			wantErr: "plate must not contain control characters",
		},
		{
			name:    "zero route_id",
			body:    `{"plate":"BUS-1","route_id":0}`,
			wantErr: "route_id must be a positive integer",
		},
		{
			name:    "negative driver_id",
			body:    `{"plate":"BUS-1","driver_id":-3}`,
			wantErr: "driver_id must be a positive integer",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, msg := parseBusBody(strings.NewReader(tt.body))
			if msg != tt.wantErr {
				t.Fatalf("msg = %q, want %q", msg, tt.wantErr)
			}
			if tt.wantErr != "" {
				return
			}
			if got.Plate != tt.wantPlate {
				t.Errorf("Plate = %q, want %q", got.Plate, tt.wantPlate)
			}
			if !sameInt64Ptr(got.RouteID, tt.wantRoute) {
				t.Errorf("RouteID = %v, want %v", got.RouteID, tt.wantRoute)
			}
			if !sameInt64Ptr(got.DriverID, tt.wantDrv) {
				t.Errorf("DriverID = %v, want %v", got.DriverID, tt.wantDrv)
			}
		})
	}
}

func TestBusDupMessage(t *testing.T) {
	drvErr := &mysql.MySQLError{Number: mysqlErrDupEntry, Message: "Duplicate entry '7' for key 'buses.uq_buses_driver'"}
	if got := busDupMessage(drvErr); got != "driver is already assigned to another bus" {
		t.Errorf("got %q", got)
	}
	plateErr := &mysql.MySQLError{Number: mysqlErrDupEntry, Message: "Duplicate entry 'BUS-1' for key 'buses.uq_buses_plate'"}
	if got := busDupMessage(plateErr); got != "plate already exists" {
		t.Errorf("got %q", got)
	}
}

func int64Ptr(v int64) *int64 { return &v }

func sameInt64Ptr(a, b *int64) bool {
	if a == nil && b == nil {
		return true
	}
	if a == nil || b == nil {
		return false
	}
	return *a == *b
}
