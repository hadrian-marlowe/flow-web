.PHONY: test serve

# Run every test in tests/ (needs Node.js)
test:
	node --test tests/

# Preview the site on this Mac only. Stop with Ctrl+C.
serve:
	@echo "open http://localhost:8000"
	python3 -m http.server 8000
